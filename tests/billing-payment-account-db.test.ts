import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

const db = new PGlite();
const finance = 'a0000000-0000-0000-0000-000000000006';
const state = vi.hoisted(()=>({ actor: '', revalidatePath: vi.fn() }));
vi.mock('@/server/auth',()=>({requireUser:async()=>({id:state.actor})}));
vi.mock('next/cache',()=>({revalidatePath:state.revalidatePath}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>({
  async rpc(name:string, args:Record<string,unknown>) {
    expect(name).toBe('add_shared_billing_account');
    try {
      const {rows}=await db.query('select * from add_shared_billing_account($1,$2,$3,$4,$5)',
        [args.p_actor,args.p_bank,args.p_bank_name,args.p_holder,args.p_account]);
      return {data:rows,error:null};
    } catch (error) {
      return {data:null,error:{message:(error as Error).message}};
    }
  },
})}));
import { addBillingPaymentAccount } from '@/server/actions/payment-accounts';

beforeAll(async()=>{
  await db.exec(readFileSync('supabase/tests/00_stub_supabase.sql','utf8'));
  for (const file of readdirSync('supabase/migrations').filter(name=>name.endsWith('.sql')).sort()) {
    await db.exec(readFileSync('supabase/migrations/'+file,'utf8'));
  }
  await db.exec(readFileSync('supabase/seed.sql','utf8'));
},30000);
afterAll(()=>db.close());

it('persists a Finance account in Master Rekening before any letter is saved',async()=>{
  const {rows:[bank]}=await db.query<{id:string}>(
    "insert into master_bank (code,name,is_active) values ('TEST','Bank Uji',true) returning id");
  const form=new FormData();
  form.set('bank',bank!.id);
  form.set('holder','Pemilik Uji');
  form.set('account','000077');
  state.actor='a0000000-0000-0000-0000-000000000005';
  expect((await addBillingPaymentAccount(form)).error).toMatch(/tidak berwenang/i);
  state.actor=finance;
  const saved=await addBillingPaymentAccount(form);
  expect(saved.account?.account_number).toBe('000077');
  expect(state.revalidatePath).toHaveBeenCalledWith('/master-rekening');
  await db.exec('begin');
  try {
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[finance]);
    await db.exec('set local role authenticated');
    const {rows}=await db.query('select id,bank_id,holder_name,account_number,is_active from master_payment_accounts where id=$1',[saved.account?.id]);
    const {bank_name,...account}=saved.account!;
    expect(bank_name).toBe('Uji');
    expect(rows).toEqual([{...account,is_active:true}]);
  } finally {
    await db.exec('rollback');
  }
});

it('allows GM Finance and Super Admin to reuse a shared bank and rejects duplicates',async()=>{
  const gm='a0000000-0000-0000-0000-000000000004';
  const form=new FormData();
  form.set('bank','new');
  form.set('bankName','Gabungan');
  form.set('holder','Pemilik Uji');
  form.set('account','000007');
  state.actor=gm;
  expect((await addBillingPaymentAccount(form)).error).toMatch(/tidak berwenang/i);
  await db.query("update user_assignments set unit_id=(select id from organizational_units where code='FIN') where profile_id=$1",[gm]);
  expect((await addBillingPaymentAccount(form)).error).toMatch(/huruf kapital/i);
  form.set('bankName','GABUNGAN');
  const gmResult=await addBillingPaymentAccount(form);
  expect(gmResult.account?.account_number).toBe('000007');
  state.actor='a0000000-0000-0000-0000-000000000001';
  form.set('bankName','Bank Gabungan');
  expect((await addBillingPaymentAccount(form)).error).toMatch(/sudah terdaftar/i);
  form.set('account','000008');
  const adminResult=await addBillingPaymentAccount(form);
  expect(adminResult.account?.bank_id).toBe(gmResult.account?.bank_id);
  expect(adminResult.account?.account_number).toBe('000008');
});

it('offers a legacy entry without inserting or changing the original record',async()=>{
  const {paymentAccountCatalog}=await import('@/domain/payment-account-catalog');
  const {rows:[bank]}=await db.query<{id:string;name:string;code:string}>(
    "insert into master_bank (code,name,is_active) values ('00000123','Bank Lama (Pemilik Lama)',true) returning id,name,code");
  expect(paymentAccountCatalog([bank!],[])).toEqual({
    banks:[{id:bank!.id,name:'Lama'}],
    legacy:[{id:'legacy:'+bank!.id,bank_id:bank!.id,holder_name:'Pemilik Lama',account_number:'00000123'}],
  });
  const form=new FormData();
  form.set('bank','new');
  form.set('bankName','Bank Lama');
  form.set('holder','Pemilik Lama');
  form.set('account','00000123');
  state.actor=finance;
  expect((await addBillingPaymentAccount(form)).error).toMatch(/sudah terdaftar/i);
  expect((await db.query('select id,name,code from master_bank where id=$1',[bank!.id])).rows).toEqual([bank]);
  expect((await db.query('select id from master_payment_accounts where bank_id=$1',[bank!.id])).rows).toEqual([]);
});
