import { AccessDenied } from '@/components/ui/access-denied';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getCurrentUser, requireSuperAdmin } from '@/server/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { PaymentAccountManagement } from '../../master-rekening/management-client';
import { paymentAccountCatalog } from '@/domain/payment-account-catalog';
import { addBillingPaymentAccount } from '@/server/actions/payment-accounts';

async function saveAccount(form:FormData) {
  'use server';
  const actor=await requireSuperAdmin();
  if(!form.get('id')) {
    const result=await addBillingPaymentAccount(form);
    return {error:result.error};
  }
  const status=form.get('status');
  if(status!=='active'&&status!=='inactive')return {error:'Pilih status rekening.'};
  const {error}=await createAdminClient().rpc('manage_payment_account',{
    p_actor:actor.id,p_id:form.get('id')||null,p_bank:String(form.get('bank')||''),
    p_holder:String(form.get('holder')||''),p_account:String(form.get('account')||''),p_active:status==='active',
  });
  if(error)return {error:error.message};
  revalidatePath('/admin/bank');
  return {};
}

export default async function MasterBankPage() {
  const user=await getCurrentUser();
  if(!user?.isActive)redirect('/login');
  if(!user.isSuperAdmin)return <AccessDenied/>;
  const db=createAdminClient();
  const [banks,accounts]=await Promise.all([
    db.from('master_bank').select('id,code,name,is_active,legacy_account_materialized').order('name').order('id'),
    db.from('master_payment_accounts').select('id,bank_id,holder_name,account_number,is_active').order('holder_name'),
  ]);
  const catalog=paymentAccountCatalog(banks.data||[],accounts.data||[]);
  const names=new Map(catalog.banks.map(bank=>[bank.id,bank.name]));
  return <div className="min-w-0 space-y-4">
    <PageHeader title="Master Bank"/>
    {banks.error||accounts.error ? <p role="alert">Master bank belum dapat dimuat.</p> : <PaymentAccountManagement banks={(banks.data||[]).map(bank=>({...bank,name:names.get(bank.id)||bank.name}))}
      accounts={(accounts.data||[]).map(row=>({...row,bankName:names.get(row.bank_id)||'Tidak tersedia'}))} save={saveAccount}/>} 
  </div>;
}
