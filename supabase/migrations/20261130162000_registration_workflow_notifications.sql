begin;

alter table public.notifications
 add column registration_id uuid references public.account_registrations(id),
 add column source_audit_id uuid references public.audit_logs(id);

create unique index registration_notification_once
 on public.notifications(registration_id, recipient_id)
 where event_type='ACCOUNT_REGISTRATION_REQUESTED';
create unique index audit_notification_once
 on public.notifications(source_audit_id) where source_audit_id is not null;

create function app.notify_registration_request(p_registration uuid)
returns void language sql security definer set search_path=public,pg_temp as $$
  insert into notifications(registration_id, recipient_id, event_type, title, is_read, created_at)
  select r.id, admin.id, 'ACCOUNT_REGISTRATION_REQUESTED',
    concat(p.full_name, ' · ', coalesce(u.name,'Unit belum tersedia'), ' · ', coalesce(j.name,'Jabatan belum tersedia')),
    false, r.created_at
  from account_registrations r
  join profiles p on p.id=r.profile_id
  left join organizational_units u on u.id=r.requested_unit_id
  left join positions j on j.id=r.requested_position_id
  cross join profiles admin
  where r.id=p_registration and r.status='PENDING' and admin.is_active and admin.system_role='SUPER_ADMIN'
  on conflict do nothing;
$$;

create function app.notify_new_registration()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  perform app.notify_registration_request(new.id);
  return new;
end $$;

create trigger notify_new_registration after insert on public.account_registrations
for each row execute function app.notify_new_registration();

select app.notify_registration_request(r.id) from public.account_registrations r where r.status='PENDING';

-- R.05 numbering and generated PDF finalization previously wrote only audit entries.
-- Older signing flows already emit SIGNATURE_APPLIED from their own transaction.
create function app.notify_number_or_signed_final()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  insert into notifications(source_audit_id, recipient_id, letter_id, event_type, title, is_read)
  select new.id, l.creator_id, l.id,
    case new.action when 'FINAL_PDF_STORED' then 'SIGNED_PDF_READY' else 'NUMBER_ISSUED' end,
    case new.action when 'FINAL_PDF_STORED' then 'PDF final bertanda tangan siap diunduh.' else 'Nomor resmi surat telah diterbitkan.' end,
    false
  from letters l
  where l.id=new.letter_id and (new.action<>'FINAL_PDF_STORED' or l.required_signature_count>0)
  on conflict do nothing;
  return new;
end $$;

create trigger notify_number_or_signed_final after insert on public.audit_logs
for each row when (new.action in ('NUMBER_ISSUED','MANUAL_NUMBER_ACTIVATED','FINAL_PDF_STORED'))
execute function app.notify_number_or_signed_final();

revoke all on function app.notify_registration_request(uuid), app.notify_new_registration(),
 app.notify_number_or_signed_final() from public,anon,authenticated;

notify pgrst,'reload schema';
commit;
