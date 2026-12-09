begin;
create function public.add_shared_billing_account(p_actor uuid,p_bank uuid,p_bank_name text,p_holder text,p_account text)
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
      and (r.id is not null or (b.code=number and b.name ~ ' \([^()]+\)$'))
  ) then raise exception 'Nomor rekening ini sudah terdaftar pada bank yang sama.'; end if;
  insert into master_payment_accounts(bank_id,holder_name,account_number,is_active)
    values(bank_row.id,holder,number,true) returning master_payment_accounts.id into saved_id;
  insert into audit_logs(actor_id,action,entity_type,entity_id)
    values(p_actor,'PAYMENT_ACCOUNT_SAVED','master_payment_accounts',saved_id::text);
  return query select saved_id,bank_row.id,bank_label,holder,number;
exception when unique_violation then raise exception 'Nomor rekening ini sudah terdaftar pada bank yang sama.';
end $$;
revoke all on function public.add_shared_billing_account(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.add_shared_billing_account(uuid,uuid,text,text,text) to service_role;
notify pgrst,'reload schema';
commit;
