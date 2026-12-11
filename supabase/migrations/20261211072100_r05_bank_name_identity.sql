begin;

create function app.bank_display_name(p_code text,p_name text) returns text
language sql immutable set search_path=pg_catalog as $$
 select regexp_replace(regexp_replace(btrim(case when p_code ~ '^[0-9]{6,30}$'
  then regexp_replace(p_name,' \([^()]+\)$','') else p_name end),'^bank[[:space:]]+','','i'),'[[:space:]]+',' ','g')
$$;

create or replace function app.guard_shared_account_identity() returns trigger language plpgsql
set search_path=public,pg_temp as $$
declare bank_key text;
begin
 if tg_op='UPDATE' and new.bank_id=old.bank_id and new.account_number=old.account_number then return new;end if;
 if new.account_number !~ '^[0-9]{1,100}$' then raise exception 'Nomor rekening harus berupa angka.';end if;
 select lower(app.bank_display_name(code,name))
 into bank_key from master_bank where id=new.bank_id;
 perform pg_advisory_xact_lock(hashtextextended('master-bank:'||bank_key,0));
 if exists(select 1 from master_payment_accounts a join master_bank b on b.id=a.bank_id
  where a.id<>new.id and a.account_number=new.account_number
   and (tg_op<>'INSERT' or a.bank_id<>new.bank_id) and
   lower(app.bank_display_name(b.code,b.name))=bank_key) then
   raise exception 'Nomor rekening ini sudah terdaftar pada bank yang sama.';
 end if;
 return new;
end $$;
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
    bank_label := app.bank_display_name(bank_row.code,bank_row.name);
  else
    bank_label := app.bank_display_name(null,coalesce(p_bank_name,''));
  end if;
  if coalesce(length(bank_label),0) not between 1 and 150 then raise exception 'Lengkapi nama bank.'; end if;
  bank_key:=lower(bank_label);
  perform pg_advisory_xact_lock(hashtextextended('master-bank:'||bank_key,0));
  if p_bank is null then
    select b.* into bank_row from master_bank b where lower(app.bank_display_name(b.code,b.name))=bank_key
      order by b.is_active desc nulls last, (lower(trim(b.name))=bank_key) desc, b.id limit 1;
    if found and not coalesce(bank_row.is_active,false) then raise exception 'Bank ini nonaktif. Hubungi Super Admin.'; end if;
    if not found then
      if bank_label<>upper(bank_label) then raise exception 'Gunakan huruf kapital untuk nama bank baru.'; end if;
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
    where lower(app.bank_display_name(b.code,b.name))=bank_key
      and (r.id is not null or (not b.legacy_account_materialized and b.code=number and b.name ~ ' \([^()]+\)$'))
  ) then raise exception 'Nomor rekening ini sudah terdaftar pada bank yang sama.'; end if;
  insert into master_payment_accounts(bank_id,holder_name,account_number,is_active)
    values(bank_row.id,holder,number,true) returning master_payment_accounts.id into saved_id;
  insert into audit_logs(actor_id,action,entity_type,entity_id)
    values(p_actor,'PAYMENT_ACCOUNT_SAVED','master_payment_accounts',saved_id::text);
  return query select saved_id,bank_row.id,app.bank_display_name(bank_row.code,bank_row.name),holder,number;
exception when unique_violation then raise exception 'Nomor rekening ini sudah terdaftar pada bank yang sama.';
end $$;

commit;
