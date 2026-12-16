import {afterAll,beforeAll,expect,it} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readdirSync,readFileSync} from 'node:fs';

const db=new PGlite();
const ids=Array.from({length:6},(_,i)=>'a0000000-0000-0000-0000-00000000000'+(i+1));
const [,dir,sm,gm,accounting,staff]=ids;
beforeAll(async()=>{
 for(const name of ['00_stub_supabase.sql','00_stub_storage.sql'])await db.exec(readFileSync('supabase/tests/'+name,'utf8'));
 for(const name of readdirSync('supabase/migrations').sort().filter(f=>f.endsWith('.sql')))await db.exec(readFileSync('supabase/migrations/'+name,'utf8'));
 for(const path of ['supabase/seed.sql','supabase/tests/00_workflow_fixtures.sql'])await db.exec(readFileSync(path,'utf8'));
 await db.exec('grant usage on schema app,auth,public to authenticated');
},30000);
afterAll(()=>db.close());

async function revision(id:string){
 return (await db.query<{revision:number}>('select revision from dispositions where id=$1',[id])).rows[0]!.revision;
}
async function action(actor:string|undefined,verb:string,id:string,target?:string,note='Hasil uji'){
 return (await db.query<{id:string}>('select disposition_workflow($1,$2,$3,$4,$5) id',
  [actor,verb,id,await revision(id),JSON.stringify({note,recipientId:target,operationKey:crypto.randomUUID()})])).rows[0]!.id;
}
async function root(receiver=dir,sender=gm){
 const {rows:[row]}=await db.query<{id:string}>(`
  select save_internal_draft_with_disposition($1,
  jsonb_build_object('source','CREATE','letterTypeCode','IN','categoryCode','PEMBERITAHUAN',
    'subject','Rangkaian uji','letterDate',(now() at time zone 'Asia/Jakarta')::date,
    'recipientUserId',$2::uuid,'officialSenderId',$3::uuid,'signatureMode','IN_APP','signerIds','[]'::jsonb,
    'areas','[]'::jsonb,'content','Surat pemeriksaan','includeDisposition',true),
  jsonb_build_object('path',$1::uuid::text||'/uji.docx','format','DOCX','hash','fixture')) id`,[staff,receiver,sender]);
 const letter=row!.id;
 await db.query('select test_support.submit($1,$2)',[staff,letter]);
 await db.query("select review_letter($1,$2,'APPROVE',(select revision from letters where id=$2),null)",[sender,letter]);
 const record = (actor: string | undefined) => db.query(`select record_numbered_document($1,$2,
  (select current_version_id from letters where id=$2),
  jsonb_build_object('path',$1::uuid::text||'/numbered.docx','hash','fixture','format','DOCX'))`,[actor,letter]);
 await expect(record(staff)).rejects.toThrow(/berwenang/);
 await expect(record(receiver)).rejects.toThrow(/berwenang/);
 await record(sender);
 const pdf=sender+'/'+letter+'.pdf';
 await db.query("insert into storage.objects(bucket_id,name) values('letter-documents',$1)",[pdf]);
 const finalize = (actor: string | undefined) => db.query(`select finalize_letter_with_pdf($1,$2,
  (select revision from letters where id=$2),(select current_version_id from letters where id=$2),
  jsonb_build_object('path',$3::text,'hash',repeat('a',64),'format','PDF'))`,[actor,letter,pdf]);
 await expect(finalize(staff)).rejects.toThrow(/berwenang/);
 await expect(finalize(receiver)).rejects.toThrow(/berwenang/);
 await finalize(sender);
 await finalize(sender);
 expect((await db.query('select finalized_by from letters where id=$1',[letter])).rows).toEqual([{finalized_by:sender}]);
 expect((await db.query("select id from number_issuances where letter_id=$1",[letter])).rows).toHaveLength(1);
 expect((await db.query("select id from letter_versions where letter_id=$1 and file_format='PDF'",[letter])).rows).toHaveLength(1);
 await db.query(`select dispatch_internal_letter($1,$2,v.id,v.file_hash,$3) from letter_versions v
  join letters l on l.current_version_id=v.id where l.id=$2`,[sender,letter,crypto.randomUUID()]);
 return (await db.query<{id:string}>('select id from dispositions where letter_id=$1',[letter])).rows[0]!.id;
}
async function decide(id:string,decision:string,recipient?:string,note='Arahan uji',actor=dir){
 return db.query('select decide_disposition_request($1,$2,$3,$4,$5,$6)',[actor,id,await revision(id),decision,note,recipient||null]);
}

it('returns each result to the direct reviewer and completes only after the root review',async()=>{
 const task=await root();
 await expect(decide(task,'FOLLOW_UP',staff)).rejects.toThrow(/langsung/);
 await expect(decide(task,'FOLLOW_UP',sm)).rejects.toThrow(/langsung/);
 await decide(task,'FOLLOW_UP',gm);
 await expect(action(gm,'FORWARD',task,staff)).rejects.toThrow(/langsung/);
 const toSm=await action(gm,'FORWARD',task,sm);
 await expect(action(gm,'FORWARD',task,sm)).rejects.toThrow(/tahap/);
 await expect(action(gm,'SUBMIT',task)).rejects.toThrow(/bawahan/);
 await expect(action(sm,'FORWARD',toSm,accounting)).rejects.toThrow(/langsung/);
 const toStaff=await action(sm,'FORWARD',toSm,staff);
 await expect(action(staff,'FORWARD',toStaff,accounting)).rejects.toThrow(/langsung/);
 await expect(action(dir,'ACCEPT',toStaff)).rejects.toThrow(/berwenang/);
 await action(staff,'SUBMIT',toStaff);
 await expect(action(sm,'RETURN',toStaff,undefined,'')).rejects.toThrow(/perbaiki/);
 await action(sm,'RETURN',toStaff,undefined,'Perbaiki rincian');
 await action(staff,'SUBMIT',toStaff);
 await action(sm,'ACCEPT',toStaff);
 await action(sm,'SUBMIT',toSm);
 await action(gm,'ACCEPT',toSm);
 expect((await db.query('select status from dispositions where id=$1',[task])).rows).toEqual([{status:'IN_PROGRESS'}]);
 await action(gm,'SUBMIT',task);
 await action(dir,'ACCEPT',task);
 const {rows}=await db.query<{status:string;letter_id:string}>('select status,letter_id from dispositions where id in($1,$2,$3)',[task,toSm,toStaff]);
 expect(rows.every(row=>row.status==='DONE')).toBe(true);
 expect(new Set(rows.map(row=>row.letter_id)).size).toBe(1);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[accounting]);
 await db.exec('set role authenticated');
 try{
  expect((await db.query('select id from dispositions where id in($1,$2,$3)',[task,toSm,toStaff])).rows).toEqual([]);
  expect((await db.query("select has_function_privilege('public.disposition_workflow(uuid,text,uuid,integer,jsonb)','execute') allowed")).rows).toEqual([{allowed:false}]);
 }finally{await db.exec('reset role');}
});

it('allows decisions without tasks and direct completion at GM or SM',async()=>{
 for(const decision of ['APPROVED','REJECTED']){
  const task=await root();
  await decide(task,decision);
  expect((await db.query('select status,request_decision from dispositions where id=$1',[task])).rows).toEqual([{status:'DONE',request_decision:decision}]);
 }
 const first=await root();
 await decide(first,'FOLLOW_UP',gm);
 await action(gm,'SUBMIT',first);
 await action(dir,'ACCEPT',first);
 const second=await root();
 await decide(second,'FOLLOW_UP',gm);
 const assigned=await action(gm,'FORWARD',second,sm);
 await action(sm,'SUBMIT',assigned);
 await action(gm,'ACCEPT',assigned);
 await action(gm,'SUBMIT',second);
 await action(dir,'ACCEPT',second);
 expect((await db.query('select status from dispositions where id in($1,$2)',[first,second])).rows).toEqual([{status:'DONE'},{status:'DONE'}]);
});

it('starts at GM when the recipient of the source letter is GM',async()=>{
 const task=await root(gm,sm);
 await expect(decide(task,'FOLLOW_UP',staff,'Instruksi',gm)).rejects.toThrow(/langsung/);
 await decide(task,'FOLLOW_UP',sm,'Instruksi',gm);
 await action(sm,'SUBMIT',task);
 await action(gm,'ACCEPT',task);
 expect((await db.query('select status from dispositions where id=$1',[task])).rows).toEqual([{status:'DONE'}]);
});

it('rejects a decision by the drafter or official sender', async () => {
 const task=await root();
 await expect(decide(task,'APPROVED',undefined,'',staff)).rejects.toThrow(/penerima surat/);
 await expect(decide(task,'APPROVED',undefined,'',gm)).rejects.toThrow(/penerima surat/);
 expect((await db.query('select request_decision from dispositions where id=$1',[task])).rows)
  .toEqual([{request_decision:null}]);
});


it('delivers approved and rejected decisions to official sender, not the drafter',async()=>{
  for(const decision of ['APPROVED','REJECTED']){
    const task=await root();
    await decide(task,decision);
    const {rows:[record]}=await db.query<{requester_id:string;recipient_id:string;decision_receiver_id:string;request_decision:string}>(
      'select requester_id,recipient_id,decision_receiver_id,request_decision from dispositions where id=$1',[task]);
    expect(record).toMatchObject({requester_id:staff,recipient_id:gm,decision_receiver_id:gm,request_decision:decision});
    const {rows:notices}=await db.query<{recipient_id:string}>(
      `select recipient_id from notifications where disposition_id=$1 and title=$2`,
      [task,decision==='APPROVED'?'Permintaan disposisi disetujui':'Permintaan disposisi ditolak']);
    expect(notices).toEqual([{recipient_id:gm}]);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[gm]);
    await db.exec('set role authenticated');
    try{
      expect((await db.query('select id from dispositions where id=$1',[task])).rows).toHaveLength(1);
    }finally{await db.exec('reset role');}
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[accounting]);
    await db.exec('set role authenticated');
    try{
      expect((await db.query('select id from dispositions where id=$1',[task])).rows).toEqual([]);
    }finally{await db.exec('reset role');}
  }
});
