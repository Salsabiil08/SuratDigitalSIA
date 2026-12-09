import { AccessDenied } from '@/components/ui/access-denied';
import { getCurrentUser } from '@/server/auth';
import { redirect } from 'next/navigation';

export default async function LegacyAdminSeriPage() {
  const user=await getCurrentUser();
  if(!user)redirect('/login');
  if(!user.isSuperAdmin)return <AccessDenied/>;
  redirect('/admin/persuratan?tab=seri');
}
