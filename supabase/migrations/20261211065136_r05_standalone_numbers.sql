begin;
alter table public.manual_number_reservations add column standalone boolean not null default false,
 add column letter_date date,add column recipient_name text,add column number_metadata jsonb;
create function take_official_number(p_actor uuid,p_type text,p_subject text,p_sender uuid,p_recipient uuid,p_recipient_text text,p_category text,p_date date,p_key uuid) returns manual_number_reservations
language plpgsql security invoker set search_path=public,pg_temp as $$
declare a user_assignments;t letter_types;s number_series;r manual_number_reservations;pos uuid;yr integer;seq integer;floor_value integer;unit_code text;pos_code text;v_now timestamptz:=now();number text; p_signer uuid; category_value text; recipient_name text; meta jsonb;
begin
 a:=app.active_assignment(p_actor);if a.id is null then raise exception 'Akun tidak memiliki penugasan aktif.';end if;
 if p_key is null or nullif(trim(p_subject),'') is null or length(trim(p_subject))>500 then raise exception 'Jenis dan perihal surat wajib diisi.';end if;
 perform pg_advisory_xact_lock(hashtextextended('manual-number:'||p_actor::text||p_key::text,0));
 select * into t from letter_types where code=p_type and is_active;if t.id is null then raise exception 'Jenis surat tidak tersedia.';end if;
 select * into r from manual_number_reservations where owner_id=p_actor and request_key=p_key;
 meta:=jsonb_build_object('sender',p_sender,'recipient',p_recipient,'recipientText',nullif(btrim(p_recipient_text),''),'category',p_category,'date',p_date);
 if r.id is not null then
  if r.letter_type_id<>t.id or r.subject<>trim(p_subject) or not r.standalone or r.number_metadata is distinct from meta then raise exception 'Permintaan sudah tercatat. Buka nomor yang sudah diambil.';end if;
  return r;
 end if;
 if p_date is null or p_date<(v_now at time zone 'Asia/Jakarta')::date then raise exception 'Tanggal surat mundur memerlukan alur khusus.';end if;
 select numbering_code into category_value from document_categories where code=p_category and is_active;
 if category_value is null then raise exception 'Pilih kategori surat yang aktif.';end if;
 if t.category='BILLING' then
  if t.creator_unit_id is distinct from a.unit_id then raise exception 'Surat penagihan khusus unit Finance.';end if;
  raise exception 'Penerbitan nomor tagihan memerlukan persetujuan. Gunakan alur Surat Pengantar Tagihan.';
 elsif t.category='INTERNAL' then
  if p_recipient is null or p_sender is null or not exists(select 1 from app.r05_internal_senders(p_actor,p_recipient) sender where sender=p_sender)
  then raise exception 'Kepada dan Dari tidak sesuai penugasan aktif.';end if;
  if p_sender<>p_actor then raise exception 'Penerbitan memerlukan persetujuan pengirim resmi. Nomor belum diterbitkan.';end if;
  select full_name into recipient_name from profiles where id=p_recipient and is_active;
 elsif t.category='EXTERNAL' then
  if p_sender is null or not app.valid_signer(p_sender) then raise exception 'Pilih pengirim resmi yang berwenang.';end if;
  if p_sender<>p_actor then raise exception 'Penerbitan memerlukan persetujuan pengirim resmi. Nomor belum diterbitkan.';end if;
  p_signer:=p_sender;
  recipient_name:=nullif(btrim(p_recipient_text),'');
 else raise exception 'Jenis surat tidak tersedia.';
 end if;
 if recipient_name is null or length(recipient_name)>500 then raise exception 'Lengkapi Kepada.';end if;
 if t.series_basis='SIGNER_POSITION' then
  if p_signer is null or not app.valid_signer(p_signer) then raise exception 'Pilih penandatangan untuk menentukan seri nomor.';end if;
  pos:=(app.active_assignment(p_signer)).position_id;
 elsif p_signer is not null then raise exception 'Penandatangan seri tidak diperlukan untuk jenis ini.';
 end if;
 select * into s from number_series where letter_type_id=t.id and status='ACTIVE' and ((t.series_basis='SIGNER_POSITION' and position_id=pos) or (t.series_basis='CREATOR_UNIT' and unit_id=a.unit_id)) order by id limit 1;
 if s.id is null then raise exception 'Seri nomor belum tersedia untuk akun ini.';end if;
 yr:=extract(year from v_now at time zone 'Asia/Jakarta');
 select coalesce(max((regexp_match(l.official_number,'^([0-9]{3,})[0-9]{2}[-/]'))[1]::integer),0) into floor_value from letters l where l.letter_type_id=t.id and right(l.official_number,4)=yr::text and ((t.series_basis='CREATOR_UNIT' and l.creator_unit_id=a.unit_id) or (t.series_basis='SIGNER_POSITION' and (app.active_assignment(l.signer_id)).position_id=pos));
 insert into number_counters(series_id,year,last_value) values(s.id,yr,floor_value) on conflict(series_id,year) do update set last_value=greatest(number_counters.last_value,excluded.last_value);
 update number_counters set last_value=last_value+1 where series_id=s.id and year=yr returning last_value into seq;
 select code into unit_code from organizational_units where id=a.unit_id;select code into pos_code from positions where id=pos;
 number:=build_official_number(s.pattern,seq,v_now,unit_code,pos_code,t.code);
 if number !~ '/[0-9]{2}\.[0-9]{4}$' then raise exception 'Seri kategori harus diakhiri periode bulan dan tahun.';end if;
 number:=regexp_replace(number,'/([0-9]{2}\.[0-9]{4})$','/'||category_value||'/\1');
 if exists(select 1 from letters where official_number=number) or exists(select 1 from number_issuances where official_number=number) then raise exception 'Nomor sudah tercatat. Hubungi pengelola seri.';end if;
 insert into manual_number_reservations(owner_id,creator_unit_id,letter_type_id,series_id,reserved_signer_id,reserved_position_id,subject,official_number,year,sequence_number,pattern_snapshot,request_key,standalone,number_metadata,letter_date,recipient_name,status)
 values(p_actor,a.unit_id,t.id,s.id,p_signer,pos,trim(p_subject),number,yr,seq,jsonb_build_object('pattern',s.pattern,'unit',unit_code,'position',pos_code,'type',t.code,'category',category_value)::text,p_key,true,meta,p_date,recipient_name,'COMPLETED') returning * into r;
 insert into audit_logs(actor_id,action,entity_type,entity_id,official_number,metadata) values(p_actor,'STANDALONE_NUMBER_ISSUED','manual_number_reservations',r.id::text,number,jsonb_build_object('series_id',s.id,'year',yr,'sequence_number',seq));
 return r;
end $$;

revoke all on function public.take_official_number(uuid,text,text,uuid,uuid,text,text,date,uuid) from public,anon,authenticated;
grant execute on function public.take_official_number(uuid,text,text,uuid,uuid,text,text,date,uuid) to service_role;

do $register$
declare signature regprocedure; definition text; updated text;
begin
 foreach signature in array array['public.read_number_register(text,text,integer,integer,text,integer,integer)'::regprocedure,
  'public.read_admin_number_history_v2(uuid,text,text,integer,integer,text,integer,integer)'::regprocedure] loop
  definition:=pg_get_functiondef(signature);
  updated:=replace(definition,'select m.id,m.sequence_number,m.official_number,l.letter_date',
      'select m.id,m.sequence_number,m.official_number,coalesce(m.letter_date,l.letter_date)');
  updated:=replace(updated,$find$s.full_name,coalesce(r.full_name,nullif(concat_ws(' / ',l.recipient_external_name,l.recipient_external_org),'')),
   coalesce(l.subject,m.subject)$find$,$replace$s.full_name,coalesce(m.recipient_name,r.full_name,nullif(concat_ws(' / ',l.recipient_external_name,l.recipient_external_org),'')),
   coalesce(l.subject,m.subject)$replace$);
  if updated=definition or position('m.recipient_name' in updated)=0 then raise exception 'Definisi Register Nomor berbeda';end if;
  execute updated;
 end loop;
end $register$;

alter table public.manual_number_reservations add constraint standalone_no_document
 check (not standalone or (letter_id is null and uploaded_version_id is null and status in ('COMPLETED','CANCELLED') and letter_date is not null));

create function app.can_cancel_standalone_number(p_actor uuid,p_id uuid) returns boolean
language sql stable security invoker set search_path=public,pg_temp as $$
 select exists(
  select 1 from manual_number_reservations r join letter_types t on t.id=r.letter_type_id
  join organizational_units u on u.id=r.creator_unit_id and u.is_active
  cross join lateral app.active_assignment(p_actor) a
  where r.id=p_id and r.owner_id=p_actor and r.standalone and r.status='COMPLETED'
    and ((t.category='EXTERNAL' and r.reserved_signer_id=p_actor and app.valid_signer(p_actor))
      or (t.category='INTERNAL' and (u.head_assignment_id=a.id or exists(
         select 1 from authority_delegations d where d.scope_unit_id=u.id and d.grantor_assignment_id=u.head_assignment_id
           and d.grantee_assignment_id=a.id and d.authority_type='LETTER_CANCELLATION' and d.is_active
           and (d.valid_from is null or d.valid_from<=(now() at time zone 'Asia/Jakarta')::date)
           and (d.valid_until is null or d.valid_until>=(now() at time zone 'Asia/Jakarta')::date)
       ))))
 )
$$;
revoke all on function app.can_cancel_standalone_number(uuid,uuid) from public,anon,authenticated;

create function public.can_cancel_taken_number(p_actor uuid,p_id uuid) returns boolean
language sql stable security invoker set search_path=public,pg_temp as $$
 select app.can_cancel_standalone_number(p_actor,p_id)
$$;
create function public.cancel_taken_number(p_actor uuid,p_id uuid,p_reason text) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
declare record_num manual_number_reservations;
begin
 if length(btrim(coalesce(p_reason,''))) not between 1 and 1000 then raise exception 'Isi alasan pembatalan nomor.';end if;
 select * into record_num from manual_number_reservations where id=p_id and owner_id=p_actor and standalone for update;
 if not found then raise exception 'Nomor tidak tersedia.';end if;
 if record_num.status='CANCELLED' and (app.active_assignment(p_actor)).id is not null then return;end if;
 if not app.can_cancel_standalone_number(p_actor,p_id) then raise exception 'Akun ini bukan pemegang otorisasi pembatalan.';end if;
 update manual_number_reservations set status='CANCELLED' where id=p_id;
 insert into audit_logs(actor_id,action,entity_type,entity_id,status_before,status_after,official_number,reason)
 values(p_actor,'STANDALONE_NUMBER_CANCELLED','manual_number_reservations',p_id::text,'COMPLETED','CANCELLED',record_num.official_number,btrim(p_reason));
end $$;
revoke all on function public.can_cancel_taken_number(uuid,uuid),public.cancel_taken_number(uuid,uuid,text) from public,anon,authenticated;
grant execute on function app.can_cancel_standalone_number(uuid,uuid),public.can_cancel_taken_number(uuid,uuid),public.cancel_taken_number(uuid,uuid,text) to service_role;

notify pgrst,'reload schema';
commit;
