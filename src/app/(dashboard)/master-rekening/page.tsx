import { redirect } from 'next/navigation';
import { requireSuperAdmin } from '@/server/auth';

export default async function PaymentAccountsPage() {
  await requireSuperAdmin();
  redirect('/admin/bank');
}
