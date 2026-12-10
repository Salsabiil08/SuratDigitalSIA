import { CategorySection } from './category-section';
import { AccessDenied } from '@/components/ui/access-denied';
import { redirect } from 'next/navigation';
import { PageHeader } from '@/components/ui/page-header';
import { MasterTabs } from '@/components/master/master-tabs';
import { getCurrentUser } from '@/server/auth';
import { LetterheadSection } from './letterhead-section';
import { NumberingSection } from './numbering-section';
import { RecipientSenderSection } from './recipient-sender-section';
import { AdminSigningSection } from './signing-section';

const tabs = [
  ['kop', 'Kop dan Template Surat'],
  ['kepada-dari', 'Master Kepada dan Dari'],
  ['jenis', 'Jenis Surat'],
  ['kategori', 'Kategori Surat'],
  ['seri', 'Seri Penomoran'],
  ['ttd', 'Tanda Tangan'],
  ['stempel', 'Stempel'],
] as const;

export default async function MasterPersuratanPage({searchParams}: {searchParams: Promise<{tab?: string}>}) {
  const user = await getCurrentUser();
  if (!user?.isActive) redirect('/login');
  if (!user.isSuperAdmin) return <AccessDenied/>;
  const requested = (await searchParams).tab;
  const tab = tabs.find(([id])=>id===requested)?.[0] ?? 'kop';
  return <div className="min-w-0 space-y-4">
    <PageHeader title="Master Persuratan"/>
    <MasterTabs path="/admin/persuratan" label="Master Persuratan" tabs={tabs} active={tab}/>
    {tab==='kategori' ? <CategorySection/> : tab==='kepada-dari' ? <RecipientSenderSection/> : tab==='kop' ? <LetterheadSection/> : tab==='jenis'||tab==='seri'
      ? <NumberingSection tab={tab}/> : <AdminSigningSection user={user} tab={tab}/>}
  </div>;
}
