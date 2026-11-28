\set ON_ERROR_STOP on
begin;
grant usage on schema app,auth,public to authenticated;
grant select on letters,profiles,organizational_units,letter_types to authenticated;
do $$
declare
 admin_id uuid := 'a0000000-0000-0000-0000-000000000001';
 staff uuid := 'a0000000-0000-0000-0000-000000000005';
 unrelated uuid := 'a0000000-0000-0000-0000-000000000006';
 draft uuid;
 issued number_issuances;
 reserved manual_number_reservations;
begin
 reserved:=reserve_manual_letter_number(staff,'IN','Reservasi uji register',null,gen_random_uuid());
 draft:=test_support.draft(staff);
 perform test_support.submit(staff,draft);
 issued:=test_support.number(staff,draft,'register-test');
 perform set_config('request.jwt.claim.sub',staff::text,true);
 set local role authenticated;
 assert exists(select 1 from read_number_register(issued.official_number) r where r.issuance_id=issued.id);
 assert exists(select 1 from read_number_register(reserved.official_number,'IN',reserved.year,null,'ISSUED') r where r.issuance_id=reserved.id);
 assert not exists(select 1 from read_number_register('must not match') r where r.issuance_id=issued.id);
 reset role;
 update number_issuances set status='CANCELLED' where id=issued.id;
 set local role authenticated;
 assert exists(select 1 from read_number_register(issued.official_number,'IN',issued.year,null,'CANCELLED') r where r.issuance_id=issued.id);
 perform set_config('request.jwt.claim.sub',unrelated::text,true);
 assert not exists(select 1 from read_number_register(issued.official_number) r where r.issuance_id=issued.id);
 assert not exists(select 1 from read_number_register(reserved.official_number) r where r.issuance_id=reserved.id);
 reset role;
 assert exists(select 1 from read_admin_number_history_v2(admin_id,reserved.official_number,'IN',reserved.year,null,'ISSUED',0,50) r where r.issuance_id=reserved.id and r.subject='Reservasi uji register');
 assert not has_function_privilege('authenticated','public.read_admin_number_history_v2(uuid,text,text,integer,integer,text,integer,integer)','EXECUTE');
 assert exists(select 1 from read_admin_number_history(admin_id,issued.official_number,'IN',issued.year,null,'CANCELLED',0,50) r where r.issuance_id=issued.id);
 assert not exists(select 1 from read_admin_number_history(admin_id,issued.official_number,'KRE',null,null,'',0,50));
 assert not exists(select 1 from read_admin_number_history(unrelated,issued.official_number,'',null,null,'',0,50));
 assert not has_function_privilege('authenticated','public.read_admin_number_history(uuid,text,text,integer,integer,text,integer,integer)','EXECUTE');
end $$;
rollback;
