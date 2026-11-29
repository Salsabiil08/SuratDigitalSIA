begin;
alter table public.official_signing_assets
 drop constraint official_signing_assets_pkey,
 drop constraint official_signing_assets_kind_check,
 add column version integer not null default 1,
 add column is_active boolean not null default true,
 add primary key(owner_id,kind,version),
 add check(kind in ('SIGNATURE','STAMP','COMPANY_STAMP')),
 add check(kind='COMPANY_STAMP' or (version=1 and is_active));
create unique index company_stamp_version on public.official_signing_assets(version) where kind='COMPANY_STAMP';
create unique index company_stamp_active on public.official_signing_assets(kind) where kind='COMPANY_STAMP' and is_active;

create function public.publish_company_stamp(p_actor uuid,p_path text,p_hash text) returns integer
language plpgsql security invoker set search_path=public,pg_temp as $$
declare next_version integer;
begin
 if not exists(select 1 from profiles actor where actor.id=p_actor and is_active and system_role='SUPER_ADMIN') then
  raise exception 'Akun tidak berwenang mengelola stempel perusahaan.';
 end if;
 if p_path not like p_actor::text||'/company/%'
  or not exists(select 1 from storage.objects where bucket_id='signature-assets' and name=p_path) then
  raise exception 'Berkas stempel belum tersimpan.';
 end if;
 perform pg_advisory_xact_lock(hashtext('siadocs.company_stamp'));
 select coalesce(max(version),0)+1 into next_version from official_signing_assets where kind='COMPANY_STAMP';
 update official_signing_assets set is_active=false where kind='COMPANY_STAMP' and is_active;
 insert into official_signing_assets(owner_id,kind,storage_path,file_hash,version)
 values(p_actor,'COMPANY_STAMP',p_path,p_hash,next_version);
 insert into audit_logs(actor_id,action,entity_type,entity_id,metadata)
 values(p_actor,'COMPANY_STAMP_PUBLISHED','official_signing_assets',next_version::text,jsonb_build_object('hash',p_hash));
 return next_version;
end $$;

create function public.read_signing_readiness(p_actor uuid)
returns table(id uuid,full_name text,position_name text,unit_name text,updated_at timestamptz)
language plpgsql stable security invoker set search_path=public,pg_temp as $$
begin
 return query select p.id,p.full_name,pos.name,u.name,
   case when object.name is not null then asset.updated_at end
 from profiles p cross join lateral app.active_assignment(p.id) a
 join positions pos on pos.id=a.position_id
 join organizational_units u on u.id=a.unit_id
 left join official_signing_assets asset on asset.owner_id=p.id and asset.kind='SIGNATURE'
 left join storage.objects object on object.bucket_id='signature-assets' and object.name=asset.storage_path
 where p.system_role<>'SUPER_ADMIN' and a.is_official_signer and pos.code in ('SM','DIR')
   and exists(select 1 from profiles actor where actor.id=p_actor and is_active and system_role='SUPER_ADMIN')
 order by pos.level desc,p.full_name,p.id;
end $$;
revoke all on function public.publish_company_stamp(uuid,text,text),public.read_signing_readiness(uuid) from public,anon,authenticated;
grant execute on function public.publish_company_stamp(uuid,text,text),public.read_signing_readiness(uuid) to service_role;
create or replace function public.save_official_signing_asset(
 p_actor uuid,p_kind text,p_path text,p_hash text
) returns void language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if p_kind not in ('SIGNATURE','STAMP') or not app.valid_signer(p_actor)
 or exists(select 1 from profiles actor where actor.id=p_actor and system_role='SUPER_ADMIN') then raise exception 'Akun tidak berwenang mengelola aset pengesahan.';end if;
 if not exists(select 1 from storage.objects where bucket_id='signature-assets' and name=p_path) then
   raise exception 'Berkas aset belum tersimpan.';
 end if;
 insert into official_signing_assets(owner_id,kind,storage_path,file_hash)
 values(p_actor,p_kind,p_path,p_hash)
 on conflict(owner_id,kind,version) do update set storage_path=excluded.storage_path,file_hash=excluded.file_hash,updated_at=now();
 insert into audit_logs(actor_id,action,entity_type,entity_id,metadata)
 values(p_actor,'SIGNING_ASSET_SAVED','official_signing_assets',p_actor::text,jsonb_build_object('kind',p_kind,'hash',p_hash));
end $$;
create or replace function public.confirm_r05_signing(p_actor uuid,p_letter uuid,p_revision integer,p_mode text,p_stamp boolean,p_note text default null)
returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare l letters; signature official_signing_assets; stamp official_signing_assets; dest text;
begin
 -- Match activation's lock order for old manual reservations.
 perform 1 from manual_number_reservations where letter_id=p_letter for update;
 select * into l from letters where id=p_letter for update;
 if l.id is null or l.official_sender_id is null or l.finalized_at is not null
 or l.revision is distinct from p_revision or not app.valid_signer(p_actor)
 or exists(select 1 from profiles actor where actor.id=p_actor and system_role='SUPER_ADMIN')
 or not coalesce(p_actor=any(l.signer_ids),false)
 then raise exception 'Anda bukan penandatangan aktif untuk versi ini.';end if;
 select * into signature from official_signing_assets where owner_id=p_actor and kind='SIGNATURE';
 if signature.owner_id is null then raise exception 'Unggah TTD di Master Pengesahan terlebih dahulu.';end if;
 if p_stamp then
  select * into stamp from official_signing_assets where kind='COMPANY_STAMP' and is_active;
  if stamp.owner_id is null then raise exception 'Stempel perusahaan belum aktif. Lanjutkan tanpa stempel atau hubungi Super Admin.';end if;
 end if;
 if p_mode='SUBMIT' and l.creator_id=p_actor and l.required_signature_count=2 then
  dest:=submit_letter_for_approval(p_actor,p_letter,p_revision,true);
 elsif p_mode='APPROVE' then
  dest:=review_letter(p_actor,p_letter,'APPROVE',p_revision,p_note);
 elsif p_mode='SELF' and l.creator_id=p_actor and l.official_sender_id=p_actor and l.required_signature_count=1
   and l.status='READY_TO_ISSUE' and jsonb_array_length(l.approval_plan)=0 then
  dest:=l.status;
 else raise exception 'Tindakan pengesahan tidak sesuai tahap surat.';
 end if;
 select * into l from letters where id=p_letter;
 insert into r05_signing_consents(letter_id,approval_version_id,approval_cycle,signer_id,signature_path,signature_hash,stamp_path,stamp_hash)
 values(l.id,l.approval_plan_version,l.approval_cycle,p_actor,signature.storage_path,signature.file_hash,stamp.storage_path,stamp.file_hash);
 insert into audit_logs(actor_id,letter_id,action,entity_type,entity_id,version_id,metadata)
 values(p_actor,l.id,'SIGNING_AUTHORIZED','letters',l.id::text,l.approval_plan_version,jsonb_build_object('approval_cycle',l.approval_cycle,'stamp',p_stamp));
 if dest='READY_TO_ISSUE' then
  if exists(select 1 from unnest(l.signer_ids) signer where not exists(
   select 1 from r05_signing_consents c where c.letter_id=l.id and c.approval_cycle=l.approval_cycle and c.approval_version_id=l.approval_plan_version and c.signer_id=signer
  )) then raise exception 'Otorisasi seluruh penandatangan belum tercatat.';end if;
  if l.manual_number_reservation_id is null then
   perform issue_letter_number(l.id,l.creator_id,'issue-'||l.id::text);
  else
   perform activate_manual_letter_number(l.id,l.creator_id);
  end if;
  return 'NUMBERED';
 end if;
 return dest;
end $$;

notify pgrst,'reload schema';
commit;
