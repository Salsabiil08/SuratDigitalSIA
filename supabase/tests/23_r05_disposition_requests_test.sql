\set ON_ERROR_STOP on
begin;
do $$
declare staff uuid:='a0000000-0000-0000-0000-000000000005';
        sm uuid:='a0000000-0000-0000-0000-000000000003';
        unrelated uuid:='a0000000-0000-0000-0000-000000000006';
        sender_sm uuid:=gen_random_uuid();
        payload jsonb; doc jsonb; letter_key uuid; version letter_versions; dispatch uuid;
        task uuid; rev integer; asset_path text; choice text; denied boolean;
begin
 insert into auth.users(id,email) values(sender_sm,'r05-disposition-sm@example.test');
 insert into profiles(id,full_name,email,is_active) values(sender_sm,'SM Accounting fixture','r05-disposition-sm@example.test',true);
 insert into user_assignments(profile_id,position_id,unit_id,is_active)
 select sender_sm,a.position_id,c.unit_id,true from app.active_assignment(sm) a cross join app.active_assignment(staff) c;
 payload:=jsonb_build_object('source','CREATE','letterTypeCode','IN','categoryCode','PEMBERITAHUAN',
   'subject','[UJI R.05] Disposisi','letterDate',(now() at time zone 'Asia/Jakarta')::date,
   'recipientUserId',sm,'officialSenderId',sender_sm,'signatureMode','IN_APP','signerIds','[]'::jsonb,
   'areas','[]'::jsonb,'content','Korespondensi sumber');
 doc:=jsonb_build_object('path',staff::text||'/disposition-v2.docx','format','DOCX','hash','fixture-v2');
 perform app.check_disposition_request_target(staff,sm);
 denied:=false;
 begin perform app.check_disposition_request_target(staff,unrelated); exception when others then denied:=true; end;
 assert denied, 'Staf tidak boleh mengajukan disposisi kepada sesama staf';
 foreach choice in array array['NONE','APPROVED','REJECTED','FOLLOW_UP'] loop
   letter_key:=save_internal_draft_with_disposition(staff,payload||jsonb_build_object('includeDisposition',choice<>'NONE'),doc);
   assert not exists(select 1 from dispositions where letter_id=letter_key);
   perform test_support.submit(staff,letter_key);
   if exists(select 1 from letters where letters.id=letter_key and status='IN_REVIEW') then
     select revision into rev from letters where letters.id=letter_key;
     perform review_letter(sender_sm,letter_key,'APPROVE',rev,null);
   end if;
   perform test_support.number(staff,letter_key,'issue-'||letter_key::text);
   select revision into rev from letters where letters.id=letter_key;
   asset_path:=sender_sm::text||'/'||letter_key::text||'.pdf';
   insert into storage.objects(bucket_id,name) values('letter-documents',asset_path);
   perform finalize_letter_with_pdf(sender_sm,letter_key,rev,(select current_version_id from letters where letters.id=letter_key),
     jsonb_build_object('path',asset_path,'hash',repeat('b',64),'format','PDF'));
   select * into version from letter_versions where letter_versions.id=(select current_version_id from letters where letters.id=letter_key);
   dispatch:=dispatch_internal_letter(sender_sm,letter_key,version.id,version.file_hash,'send-'||letter_key::text);
   assert dispatch_internal_letter(sender_sm,letter_key,version.id,version.file_hash,'send-'||letter_key::text)=dispatch;
   if choice='NONE' then
     assert not exists(select 1 from dispositions where source_dispatch_id=dispatch);
     continue;
   end if;
   select dispositions.id,revision into strict task,rev from dispositions where source_dispatch_id=dispatch;
   assert (select requester_id=staff and giver_id=sm and request_decision is null from dispositions where dispositions.id=task);
   denied:=false;
   begin perform decide_disposition_request(sender_sm,task,rev,choice,'Catatan',staff); exception when others then denied:=true; end;
   assert denied, 'Penyetuju surat tidak boleh mengambil keputusan disposisi atas nama To';
   perform set_config('request.jwt.claim.sub',unrelated::text,true);
   set local role authenticated;
   assert not exists(select 1 from dispositions where dispositions.id=task);
   reset role;
   perform set_config('request.jwt.claim.sub',staff::text,true);
   set local role authenticated;
   assert exists(select 1 from dispositions where dispositions.id=task);
   reset role;
   if choice='REJECTED' then
     denied:=false;
     begin perform decide_disposition_request(sm,task,rev,choice,' ',null); exception when others then denied:=true; end;
     assert denied, 'Alasan penolakan wajib disimpan';
   end if;
   perform decide_disposition_request(sm,task,rev,choice,'Catatan',case when choice='FOLLOW_UP' then unrelated else null end);
   assert (select request_decision=choice from dispositions where dispositions.id=task);
   if choice='FOLLOW_UP' then
     select revision into rev from dispositions where dispositions.id=task;
     perform disposition_workflow(unrelated,'SUBMIT',task,rev,jsonb_build_object('note','Hasil pertama','operationKey',gen_random_uuid()));
     select revision into rev from dispositions where dispositions.id=task;
     perform disposition_workflow(sm,'RETURN',task,rev,jsonb_build_object('note','Perbaiki hasil','operationKey',gen_random_uuid()));
     select revision into rev from dispositions where dispositions.id=task;
     perform disposition_workflow(unrelated,'SUBMIT',task,rev,jsonb_build_object('note','Hasil revisi','operationKey',gen_random_uuid()));
     select revision into rev from dispositions where dispositions.id=task;
     perform disposition_workflow(sm,'ACCEPT',task,rev,jsonb_build_object('operationKey',gen_random_uuid()));
   end if;
   assert (select status='DONE' from dispositions where dispositions.id=task);
   assert exists(select 1 from notifications where disposition_id=task and recipient_id=sender_sm),
     'Keputusan diterima pengirim resmi bukan otomatis pembuat surat';
   assert (select decision_receiver_id=sender_sm from dispositions where dispositions.id=task);
   assert (select count(*)=1 from dispositions where source_dispatch_id=dispatch);
 end loop;
end $$;
rollback;
