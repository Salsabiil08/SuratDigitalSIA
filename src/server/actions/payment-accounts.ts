'use server';
import {requireUser} from '@/server/auth';
import {createAdminClient} from '@/lib/supabase/admin';
import {revalidatePath} from 'next/cache';

export async function addBillingPaymentAccount(form:FormData) {
 const user=await requireUser();
 const bank=String(form.get('bank')||'');
 const holder=String(form.get('holder')||'').trim();
 const account=String(form.get('account')||'').trim();
 if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(bank) || !holder || holder.length>500 || !account || account.length>100)
  return {error:'Lengkapi bank, pemilik, dan nomor rekening dengan benar.'};
 const {data,error}=await createAdminClient().rpc('manage_payment_account',{
  p_actor:user.id,p_id:null,p_bank:bank,p_holder:holder,p_account:account,p_active:true,
 });
 if(error||!data)return {error:error?.message||'Rekening belum dapat disimpan.'};
 revalidatePath('/master-rekening');
 return {account:{id:String(data),bank_id:bank,holder_name:holder,account_number:account}};
}
