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
    expect(name).toBe('manage_payment_account');
    try {
      const {rows}=await db.query<{id:string}>('select manage_payment_account($1,$2,$3,$4,$5,$6) id',
        [args.p_actor,args.p_id,args.p_bank,args.p_holder,args.p_account,args.p_active]);
      return {data:rows[0]?.id,error:null};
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
    expect(rows).toEqual([{...saved.account,is_active:true}]);
  } finally {
    await db.exec('rollback');
  }
});
