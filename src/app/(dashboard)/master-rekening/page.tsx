import { redirect } from 'next/navigation';
import { AccessDenied } from '@/components/ui/access-denied';
import { getCurrentUser } from '@/server/auth';

export default async function PaymentAccountsPage() {
  const user = await getCurrentUser();
  if (!user?.isActive) redirect('/login');
  if (!user.isSuperAdmin) return <AccessDenied/>;
  redirect('/admin/bank');
}
