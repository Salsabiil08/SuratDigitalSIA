import { afterAll, beforeAll, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';

const db=new PGlite();
const admin='a0000000-0000-0000-0000-000000000001';
const finance='a0000000-0000-0000-0000-000000000006';
const exec=(path:string)=>db.exec(readFileSync(path,'utf8'));

beforeAll(async()=>{
 await exec('supabase/tests/00_stub_supabase.sql');
 await exec('supabase/tests/00_stub_storage.sql');
 for(const file of readdirSync('supabase/migrations').sort().filter(file=>file.endsWith('.sql'))) {
  if(file.endsWith('_r05_master_accounts.sql'))await db.exec("insert into master_bank(name,code,is_active) values('Bank Uji (Pemilik Lama)','000123',true)");
  await exec('supabase/migrations/'+file);
 }
 await exec('supabase/seed.sql');
},30000);
afterAll(()=>db.close());

it('materializes the legacy account once and preserves leading zeros and bank source',async()=>{
 const {rows}=await db.query<{id:string;bank_id:string;account_number:string;holder_name:string}>("select a.id,a.bank_id,a.account_number,a.holder_name from master_payment_accounts a join master_bank b on b.id=a.bank_id where b.legacy_account_materialized");
 const original=rows[0]!;
 expect(rows).toHaveLength(1);
 expect(original).toMatchObject({account_number:'000123',holder_name:'Pemilik Lama'});
 await db.query("select manage_payment_account($1,$2,$3,'Pemilik Revisi','000125',true)",[admin,original.id,original.bank_id]);
 const added=await db.query<{account_number:string}>("select * from add_shared_billing_account($1,$2,null,'Pemilik Baru','000123')",[finance,original.bank_id]);
 expect(added.rows[0]?.account_number).toBe('000123');
 await expect(db.query("select * from add_shared_billing_account($1,$2,null,'Duplikat','000125')",[finance,original.bank_id])).rejects.toThrow(/sudah terdaftar/);
 await expect(db.query("select manage_payment_account($1,$2,$3,'Pemilik Revisi','000126',true)",[finance,original.id,original.bank_id])).rejects.toThrow(/tidak berwenang/);
 expect((await db.query("select code from master_bank where id=$1",[original.bank_id])).rows).toEqual([{code:'000123'}]);
});

it('only permits administrators to change profile status and retains assignments',async()=>{
 await expect(db.query("select manage_siadocs_user($1,$1,'Akun',false)",[finance])).rejects.toThrow(/Akses ditolak/);
 await expect(db.query("select manage_siadocs_user($1,$1,'Akun',false)",[admin])).rejects.toThrow(/Super Admin/);
 const before=await db.query('select id from user_assignments where profile_id=$1',[finance]);
 await db.query("select manage_siadocs_user($1,$2,'Doni Pratama',false)",[admin,finance]);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[finance]);
 expect((await db.query('select app.has_active_account() active')).rows).toEqual([{active:false}]);
 expect((await db.query('select id from user_assignments where profile_id=$1',[finance])).rows).toEqual(before.rows);
 await db.query("select manage_siadocs_user($1,$2,'Doni Pratama',true)",[admin,finance]);
 expect((await db.query('select app.has_active_account() active')).rows).toEqual([{active:true}]);
 expect((await db.query("select has_function_privilege('authenticated','public.manage_siadocs_user(uuid,uuid,text,boolean)','execute') allowed")).rows).toEqual([{allowed:false}]);
});
