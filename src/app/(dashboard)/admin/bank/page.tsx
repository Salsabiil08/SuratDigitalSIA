import { AccessDenied } from '@/components/ui/access-denied';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getCurrentUser, requireSuperAdmin } from '@/server/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { addBillingPaymentAccount } from '@/server/actions/payment-accounts';
import { BankManagement } from './management-client';

async function saveBank(form:FormData) {
  'use server';
  const actor=await requireSuperAdmin();
  const status=form.get('status');
  if(status!=='active'&&status!=='inactive')return {error:'Pilih status bank.'};
  const {error}=await createAdminClient().rpc('save_r05_bank',{
    p_actor:actor.id,p_id:form.get('id')||null,p_code:String(form.get('kode')||''),
    p_name:String(form.get('nama')||''),p_active:status==='active',
  });
  if(error)return {error:error.code==='23505'?'Kode bank sudah digunakan.':error.message};
  revalidatePath('/admin/bank');
  revalidatePath('/master-rekening');
  return {};
}

async function saveAccount(form:FormData) {
  'use server';
  await requireSuperAdmin();
  const result=await addBillingPaymentAccount(form);
  return {error:result.error};
}

export default async function MasterBankPage() {
  const user=await getCurrentUser();
  if(!user?.isActive)redirect('/login');
  if(!user.isSuperAdmin)return <AccessDenied/>;
  const {data,error}=await createAdminClient().from('master_bank').select('id,code,name,is_active').order('name').order('id');
  return <div className="min-w-0 space-y-4">
    <PageHeader title="Master Bank"/>
    {error ? <p role="alert">Master bank belum dapat dimuat.</p> : <BankManagement banks={data} saveBank={saveBank} saveAccount={saveAccount}/>}
  </div>;
}
