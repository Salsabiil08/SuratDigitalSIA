\set ON_ERROR_STOP on
begin;
do $$
declare
 applicant uuid := 'b9000000-0000-0000-0000-000000000010';
 admin_id uuid := 'a0000000-0000-0000-0000-000000000001';
 staff uuid := 'a0000000-0000-0000-0000-000000000005';
 req uuid;
 draft uuid;
begin
 insert into auth.users(id,email,raw_user_meta_data)
 select applicant,'notify-uat@example.test',
 jsonb_build_object('siadocs_registration',true,'full_name','Pendaftar UAT','requested_unit_id',u.id,'requested_position_id',p.id)
 from organizational_units u cross join positions p where u.code='ACH' and p.code='STF';
 select id into req from account_registrations where profile_id=applicant;
 perform app.notify_registration_request(req);
 assert (select count(*)=1 from notifications where registration_id=req);
 assert exists(select 1 from notifications where registration_id=req and recipient_id=admin_id and not is_read
  and title like 'Pendaftar UAT · Accounting · %' and created_at=(select created_at from account_registrations where id=req));
 assert not has_function_privilege('authenticated','app.notify_registration_request(uuid)','execute');
 draft:=test_support.draft(staff);
 insert into audit_logs(actor_id,letter_id,action,entity_type,entity_id)
 values(staff,draft,'NUMBER_ISSUED','letters',draft::text);
 assert exists(select 1 from notifications where recipient_id=staff and letter_id=draft and event_type='NUMBER_ISSUED');
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-000000000005',true);
do $$begin
 assert not exists(select 1 from notifications where registration_id is not null);
end $$;
select set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-000000000001',true);
do $$begin
 update notifications set is_read=true,read_at=now() where registration_id is not null and title like 'Pendaftar UAT ·%';
 assert found;
 assert not exists(select 1 from notifications where registration_id is not null and title like 'Pendaftar UAT ·%' and not is_read);
end $$;
rollback;
