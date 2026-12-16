import {afterAll,beforeAll,expect,it} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readdirSync,readFileSync} from 'node:fs';

const db=new PGlite();
const doni='a0000000-0000-0000-0000-000000000006';
const siti='a0000000-0000-0000-0000-000000000003';
const rina='a0000000-0000-0000-0000-000000000005';
const dir='a0000000-0000-0000-0000-000000000002';
const issue=(actor:string,type:string,sender:string,to:string|null,category:string,key:string)=>
 db.query<{id:string;official_number:string;sequence_number:number;letter_id:null;standalone:boolean}>("select * from take_official_number($1,$2,'Uji nomor mandiri',$3,$4,$5,$6,(now() at time zone 'Asia/Jakarta')::date,$7)",[actor,type,sender,to,to?null:'Instansi Uji',category,key]);

beforeAll(async()=>{
 for(const file of ['00_stub_supabase.sql','00_stub_storage.sql']) await db.exec(readFileSync('supabase/tests/'+file,'utf8'));
 for(const file of readdirSync('supabase/migrations').sort().filter(file=>file.endsWith('.sql')))await db.exec(readFileSync('supabase/migrations/'+file,'utf8'));
 await db.exec(readFileSync('supabase/seed.sql','utf8'));
 await db.exec('grant usage on schema public,app,auth to authenticated; grant select on profiles,letters,organizational_units,letter_types to authenticated;');
},30000);
afterAll(()=>db.close());

it('allocates a single official number per intent and shares the category sequence without creating letters',async()=>{
 const key=crypto.randomUUID();
 const first=(await issue(doni,'IN',doni,siti,'PEMBERITAHUAN',key)).rows[0]!;
 const same=(await issue(doni,'IN',doni,siti,'PEMBERITAHUAN',key)).rows[0]!;
 const next=(await issue(doni,'IN',doni,siti,'LAPORAN',crypto.randomUUID())).rows[0]!;
 expect(same.id).toBe(first.id);
 expect(first.official_number).toContain('/PBT/');
 expect(next.official_number).toContain('/LAP/');
 expect(next.sequence_number).toBe(first.sequence_number+1);
 expect(first).toMatchObject({standalone:true,letter_id:null});
 expect((await db.query('select count(*)::integer total from letters')).rows).toEqual([{total:0}]);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[doni]);
 await db.exec('set role authenticated');
 const visible=await db.query("select official_number,letter_date,recipient_name,number_status from read_number_register('Uji nomor mandiri','IN',null,null,'ISSUED')");
 await db.exec('reset role');
 expect(visible.rows).toHaveLength(2);
 expect(visible.rows[0]).toMatchObject({recipient_name:'Siti Rahma',number_status:'ISSUED'});
 expect(visible.rows[0]).toHaveProperty('letter_date');
 await expect(issue(doni,'IN',doni,siti,'PERMOHONAN',key)).rejects.toThrow(/sudah tercatat/);
 await expect(db.query("select cancel_taken_number($1,$2,'Tidak digunakan')",[doni,first.id])).rejects.toThrow(/otorisasi/);
});

it('rejects requests that require approval, grants cancellation to authorized signer, and preserves consumed numbers',async()=>{
 await expect(issue(doni,'KRE',siti,null,'PERMOHONAN',crypto.randomUUID())).rejects.toThrow(/persetujuan/);
 await expect(issue(doni,'Tag',siti,null,'PERMOHONAN',crypto.randomUUID())).rejects.toThrow(/nomor tagihan memerlukan persetujuan/);
 await expect(issue(rina,'Tag',siti,null,'PERMOHONAN',crypto.randomUUID())).rejects.toThrow(/Finance/);
 await expect(issue(doni,'IN',doni,dir,'PERMOHONAN',crypto.randomUUID())).rejects.toThrow(/penugasan/);
 const first=(await issue(dir,'KRE',dir,null,'PERMOHONAN',crypto.randomUUID())).rows[0]!;
 expect(first.official_number).toContain('/PMH/');
 await db.query("select cancel_taken_number($1,$2,'Tidak digunakan')",[dir,first.id]);
 expect((await db.query('select status,official_number from manual_number_reservations where id=$1',[first.id])).rows)
  .toEqual([{status:'CANCELLED',official_number:first.official_number}]);
 const next=(await issue(dir,'KRE',dir,null,'PERMOHONAN',crypto.randomUUID())).rows[0]!;
 expect(next.sequence_number).toBe(first.sequence_number+1);
 expect((await db.query("select has_function_privilege('authenticated','public.take_official_number(uuid,text,text,uuid,uuid,text,text,date,uuid)','execute') allowed")).rows)
  .toEqual([{allowed:false}]);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[rina]);
 await db.exec('set role authenticated');
 expect((await db.query('select id from manual_number_reservations where id=$1',[first.id])).rows).toEqual([]);
 await db.exec('reset role');
});
