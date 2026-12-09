import {AccessDenied} from '@/components/ui/access-denied';
import { getMasterOrganisasi } from '@/server/admin';
import { getCurrentUser } from '@/server/auth';
import { redirect } from 'next/navigation';
import { OrganisasiClient } from './organisasi-client';

export const dynamic = 'force-dynamic';

export default async function AdminOrganisasiPage({searchParams}: {searchParams: Promise<{tab?: string}>}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  if (!user.isSuperAdmin) return <AccessDenied/>;

  const { units, positions } = await getMasterOrganisasi();

  const tab=(await searchParams).tab;

  return (
    <OrganisasiClient
      initialUnits={units}
      initialPositions={positions}
      tab={tab==='jabatan'||tab==='unit'?tab:'struktur'}
    />
  );
}
