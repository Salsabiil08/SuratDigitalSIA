begin;
lock table public.master_bank, public.master_payment_accounts in share row exclusive mode;
alter table public.master_bank add column legacy_account_materialized boolean not null default false;

with legacy as (
 select id,name,code,is_active,regexp_replace(name,' \([^()]+\)$','') as bank_label,
   substring(name from ' \(([^()]+)\)$') as holder
 from public.master_bank where code~'^[0-9]{6,30}$' and name~' \([^()]+\)$'
), missing as (
 select distinct on (lower(b.bank_label),b.code) b.*
 from legacy b where not exists (
   select 1 from public.master_payment_accounts a join public.master_bank k on k.id=a.bank_id
   where a.account_number=b.code and lower(case when k.code~'^[0-9]{6,30}$'
     then regexp_replace(k.name,' \([^()]+\)$','') else k.name end)=lower(b.bank_label)
 )
 order by lower(b.bank_label),b.code,b.is_active desc,b.id
)
insert into public.master_payment_accounts(bank_id,holder_name,account_number,is_active)
select id,holder,code,is_active from missing;

update public.master_bank set legacy_account_materialized=true
where code~'^[0-9]{6,30}$' and name~' \([^()]+\)$';

create function app.guard_shared_account_identity() returns trigger language plpgsql
set search_path=public,pg_temp as $$
declare bank_key text;
begin
 if tg_op='UPDATE' and new.bank_id=old.bank_id and new.account_number=old.account_number then return new;end if;
 if new.account_number !~ '^[0-9]{1,100}$' then raise exception 'Nomor rekening harus berupa angka.';end if;
 select lower(case when code~'^[0-9]{6,30}$' then regexp_replace(name,' \([^()]+\)$','') else trim(name) end)
 into bank_key from master_bank where id=new.bank_id;
 perform pg_advisory_xact_lock(hashtextextended('master-bank:'||bank_key,0));
 if exists(select 1 from master_payment_accounts a join master_bank b on b.id=a.bank_id
  where a.bank_id<>new.bank_id and a.id<>new.id and a.account_number=new.account_number and
   lower(case when b.code~'^[0-9]{6,30}$' then regexp_replace(b.name,' \([^()]+\)$','') else trim(b.name) end)=bank_key) then
   raise exception 'Nomor rekening ini sudah terdaftar pada bank yang sama.';
 end if;
 return new;
end $$;
revoke all on function app.guard_shared_account_identity() from public,anon,authenticated;
create trigger shared_account_identity before insert or update of bank_id,account_number on public.master_payment_accounts
for each row execute function app.guard_shared_account_identity();

create or replace function public.add_shared_billing_account(p_actor uuid,p_bank uuid,p_bank_name text,p_holder text,p_account text)
returns table(id uuid,bank_id uuid,bank_name text,holder_name text,account_number text)
language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  bank_row public.master_bank%rowtype;
  bank_label text;
  bank_key text;
  holder text:=trim(coalesce(p_holder,''));
  number text:=trim(coalesce(p_account,''));
  saved_id uuid;
begin
  if not exists(select 1 from profiles p where p.id=p_actor and p.is_active and p.system_role='SUPER_ADMIN')
    and not (app.can_manage_payment_accounts(p_actor) and exists(
      select 1 from positions pos where pos.id=(app.active_assignment(p_actor)).position_id and pos.code in ('STF','GM')
    )) then
    raise exception 'Akun tidak berwenang menambah rekening.';
  end if;
  if length(holder) not between 1 and 500 or number !~ '^[0-9]{1,100}$' then
    raise exception 'Lengkapi nama pemilik dan nomor rekening dengan benar.';
  end if;
  if p_bank is not null then
    select b.* into bank_row from master_bank b where b.id=p_bank and b.is_active;
    if not found then raise exception 'Pilih bank aktif.'; end if;
    bank_label := case when bank_row.code ~ '^[0-9]{6,30}$' and bank_row.name ~ ' \([^()]+\)$'
      then regexp_replace(bank_row.name,' \([^()]+\)$','') else bank_row.name end;
  else
    bank_label := regexp_replace(trim(coalesce(p_bank_name,'')),'[[:space:]]+',' ','g');
  end if;
  if coalesce(length(bank_label),0) not between 1 and 150 then raise exception 'Lengkapi nama bank.'; end if;
  bank_key:=lower(bank_label);
  perform pg_advisory_xact_lock(hashtextextended('master-bank:'||bank_key,0));
  if p_bank is null then
    select b.* into bank_row from master_bank b where lower(case
      when b.code ~ '^[0-9]{6,30}$' and b.name ~ ' \([^()]+\)$' then regexp_replace(b.name,' \([^()]+\)$','')
      else trim(b.name) end)=bank_key
      order by b.is_active desc nulls last, (lower(trim(b.name))=bank_key) desc, b.id limit 1;
    if found and not coalesce(bank_row.is_active,false) then raise exception 'Bank ini nonaktif. Hubungi Super Admin.'; end if;
    if not found then
      insert into master_bank(name,is_active) values(bank_label,true) returning * into bank_row;
      insert into audit_logs(actor_id,action,entity_type,entity_id)
      values(p_actor,'BANK_SAVED','master_bank',bank_row.id::text);
    end if;
  end if;
  perform 1 from master_bank b where b.id=bank_row.id and b.is_active for share;
  if not found then raise exception 'Pilih bank aktif.'; end if;
  if exists(
    select 1 from master_bank b left join master_payment_accounts r
      on r.bank_id=b.id and r.account_number=number
    where lower(case when b.code ~ '^[0-9]{6,30}$' and b.name ~ ' \([^()]+\)$'
      then regexp_replace(b.name,' \([^()]+\)$','') else trim(b.name) end)=bank_key
      and (r.id is not null or (not b.legacy_account_materialized and b.code=number and b.name ~ ' \([^()]+\)$'))
  ) then raise exception 'Nomor rekening ini sudah terdaftar pada bank yang sama.'; end if;
  insert into master_payment_accounts(bank_id,holder_name,account_number,is_active)
    values(bank_row.id,holder,number,true) returning master_payment_accounts.id into saved_id;
  insert into audit_logs(actor_id,action,entity_type,entity_id)
    values(p_actor,'PAYMENT_ACCOUNT_SAVED','master_payment_accounts',saved_id::text);
  return query select saved_id,bank_row.id,bank_label,holder,number;
exception when unique_violation then raise exception 'Nomor rekening ini sudah terdaftar pada bank yang sama.';
end $$;

create function public.manage_siadocs_user(p_actor uuid,p_profile uuid,p_name text,p_active boolean)
returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare target profiles; today date:=(now() at time zone 'Asia/Jakarta')::date;
begin
 if not exists(select 1 from profiles where id=p_actor and is_active and system_role='SUPER_ADMIN') then raise exception 'Akses ditolak.';end if;
 if p_name is null or length(btrim(p_name)) not between 1 and 150 then raise exception 'Isi nama lengkap pengguna.';end if;
 select * into target from profiles where id=p_profile for update;
 if not found then raise exception 'Akun tidak ditemukan.';end if;
 if p_active is not null and p_active is distinct from target.is_active then
  if target.system_role='SUPER_ADMIN' or p_profile=p_actor then raise exception 'Status akun Super Admin tidak dapat diubah dari halaman ini.';end if;
  if exists(select 1 from account_registrations where profile_id=p_profile and status in ('PENDING','REJECTED')) then
   raise exception 'Selesaikan pemeriksaan pendaftaran akun terlebih dahulu.';
  end if;
  if p_active and not exists(select 1 from user_assignments a join positions p on p.id=a.position_id and p.is_active
    join organizational_units u on u.id=a.unit_id and u.is_active where a.profile_id=p_profile and a.is_active
    and (a.start_date is null or a.start_date<=today) and (a.end_date is null or a.end_date>=today)) then
   raise exception 'Akun harus memiliki penugasan aktif sebelum diaktifkan.';
  end if;
 end if;
 update profiles set full_name=btrim(p_name),is_active=coalesce(p_active,target.is_active) where id=p_profile;
 insert into audit_logs(actor_id,action,entity_type,entity_id,metadata)
 values(p_actor,'USER_ACCOUNT_UPDATED','profiles',p_profile::text,jsonb_build_object('active_before',target.is_active,'active_after',coalesce(p_active,target.is_active)));
end $$;
revoke all on function public.manage_siadocs_user(uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.manage_siadocs_user(uuid,uuid,text,boolean) to service_role;

-- A disabled account may still hold a valid Auth token until it expires.
create function app.has_active_account() returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from profiles where id=auth.uid() and is_active)
$$;
revoke all on function app.has_active_account() from public,anon;
grant execute on function app.has_active_account() to authenticated,service_role;
do $$
declare target text;
begin
 foreach target in array array['letters','letter_versions','letter_attachments','approval_steps','signature_requests',
 'billing_details','billing_items','internal_dispatches','dispatch_recipients','dispositions','notifications','master_payment_accounts'] loop
   execute format('create policy active_account_required on public.%I as restrictive for all to authenticated using (app.has_active_account()) with check (app.has_active_account())',target);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
