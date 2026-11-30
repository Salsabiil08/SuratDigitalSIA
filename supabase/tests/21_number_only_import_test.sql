\set ON_ERROR_STOP on
begin;
do $$
declare
 staff uuid := 'a0000000-0000-0000-0000-000000000005';
 director uuid := 'a0000000-0000-0000-0000-000000000002';
 sm uuid := 'a0000000-0000-0000-0000-000000000003';
 finance uuid := 'a0000000-0000-0000-0000-000000000006';
 draft uuid; source_version uuid; rev integer; denied boolean := false;
begin
 draft:=save_number_only_import(staff,jsonb_build_object(
  'source','UPLOAD','letterTypeCode','KRE','subject','Impor surat eksternal',
  'letterDate',(now() at time zone 'Asia/Jakarta')::date,'recipientName','Penerima',
  'recipientOrg','Instansi','recipientAddress','Alamat','originCity','Banda Aceh','officialSenderId',director
 ),'{"path":"source.docx","hash":"source-hash","format":"DOCX"}');
 select current_version_id,revision into source_version,rev from letters where id=draft;
 assert (select number_only_import and number_area is null and signature_mode='EXTERNAL' from letters where id=draft);
 perform review_letter(staff,draft,'PREVIEW',rev);
 assert advance_number_only_import(staff,draft,'SUBMIT',rev,false,null)='IN_REVIEW';
 select revision into rev from letters where id=draft;
 begin perform advance_number_only_import(sm,draft,'APPROVE',rev,false,null);
 exception when others then denied:=true; end;
 assert denied;
 assert (select official_number is null from letters where id=draft);
 assert advance_number_only_import(director,draft,'APPROVE',rev,false,null)='NUMBERED';
 assert advance_number_only_import(director,draft,'APPROVE',rev,false,null)='NUMBERED';
 assert (select count(*)=1 from number_issuances where letter_id=draft);
 assert (select current_version_id=source_version and finalized_at is null and official_number is not null from letters where id=draft);
 assert (select count(*)=1 from letter_versions where letter_id=draft);
 assert (select file_hash='source-hash' from letter_versions where id=source_version);
 assert not exists(select 1 from signature_requests where letter_id=draft);
 assert exists(select 1 from audit_logs where letter_id=draft and action='NUMBER_ISSUED');
 draft:=save_number_only_import(staff,jsonb_build_object(
  'source','UPLOAD','letterTypeCode','IN','subject','Impor PDF internal',
  'letterDate',(now() at time zone 'Asia/Jakarta')::date,'recipientUserId',finance,
  'officialSenderId',staff
 ),'{"path":"source.pdf","hash":"pdf-source-hash","format":"PDF"}');
 select current_version_id,revision into source_version,rev from letters where id=draft;
 perform review_letter(staff,draft,'PREVIEW',rev);
 assert advance_number_only_import(staff,draft,'SUBMIT',rev,false,null)='NUMBERED';
 assert advance_number_only_import(staff,draft,'SUBMIT',rev,false,null)='NUMBERED';
 assert (select count(*)=1 from number_issuances where letter_id=draft);
 assert (select current_version_id=source_version and finalized_at is null from letters where id=draft);
 assert (select file_hash='pdf-source-hash' from letter_versions where id=source_version);
 assert not has_function_privilege('authenticated','advance_number_only_import(uuid,uuid,text,integer,boolean,text)','EXECUTE');
end $$;
rollback;
