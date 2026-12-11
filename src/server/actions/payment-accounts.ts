'use server';
import {requireUser} from '@/server/auth';
import {createAdminClient} from '@/lib/supabase/admin';
import {normalizeBankName} from '@/domain/payment-account-catalog';
import {revalidatePath} from 'next/cache';

export async function addBillingPaymentAccount(form:FormData) {
 const user=await requireUser();
 const bank=String(form.get('bank')||'');
 const bankName=normalizeBankName(String(form.get('bankName')||''));
 const holder=String(form.get('holder')||'').trim();
 const account=String(form.get('account')||'').trim();
 if((!bank||bank==='new'?!bankName||bankName.length>150:!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(bank)) || !holder || holder.length>500 || !/^[0-9]{1,100}$/.test(account))
  return {error:'Lengkapi bank, pemilik, dan nomor rekening dengan benar.'};
 const {data,error}=await createAdminClient().rpc('add_shared_billing_account',{
  p_actor:user.id,p_bank:!bank||bank==='new'?null:bank,p_bank_name:bankName,p_holder:holder,p_account:account,
 });
 const saved=data?.[0] as {id:string;bank_id:string;bank_name:string;holder_name:string;account_number:string}|undefined;
 if(error||!saved)return {error:error?.message||'Rekening belum dapat disimpan.'};
 revalidatePath('/master-rekening');
 revalidatePath('/admin/bank');
 return {account:{...saved,bank_name:normalizeBankName(saved.bank_name)}};
}
