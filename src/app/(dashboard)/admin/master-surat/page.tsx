import { redirect } from 'next/navigation';
import { requireSuperAdmin } from '@/server/auth';

export default async function LegacyMasterLetterPage({searchParams}: {searchParams: Promise<{tab?: string}>}) {
  await requireSuperAdmin();
  redirect((await searchParams).tab==='bank'?'/admin/bank':'/admin/persuratan?tab=kop');
}
