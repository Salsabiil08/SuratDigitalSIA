import { getPendingApprovalsAction } from '@/server/actions/approvals';
import Link from 'next/link';
import { getCurrentUser } from '@/server/auth';
import { AdminMonitoringDashboard } from './admin-monitoring-dashboard';
import { PageHeader } from '@/components/ui/page-header';
import { CorrespondenceActions } from '@/components/letters/correspondence-header';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import type {ActionItem} from '@/server/actions/dashboard';
import { getDashboardDataAction } from '@/server/actions/dashboard';

export const revalidate = 0; // Data live dari Supabase

export default async function DashboardPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const user=await getCurrentUser();
  if(user?.isSuperAdmin)return <AdminMonitoringDashboard params={await searchParams}/>;
  const [data,pending]=await Promise.all([getDashboardDataAction(),user?.position?getPendingApprovalsAction().catch(()=>null):null]);
  const uniqueApprovals=[...new Map((pending||[]).map(item=>[item.letterId,item])).values()];
  const approvals=uniqueApprovals.length;
  const approvalActions:ActionItem[]=uniqueApprovals.map(item=>({
    id:item.letterId,kind:'SURAT',subject:item.subject,typeName:item.letterType,
    status:'Perlu persetujuan',recipientText:item.senderName,link:`/surat/${item.letterId}?asal=kotak-masuk`,
  }));
  const pendingActions=[...approvalActions,...data.pendingActions.filter(item=>!approvalActions.some(approval=>approval.id===item.id))];

  return (
    <div className="flex flex-col gap-3.5 sm:gap-4 w-full">
      {/* Header Dashboard Padat & Rapi */}
      <PageHeader
        title="Dashboard"
        className="pb-0"
        actions={user?.position?.code && <CorrespondenceActions/>}
      />

      <section>
          <Card className="overflow-hidden border border-[#EEEEEA]">
            <CardHeader className="py-2.5 px-4 border-b border-[#EEEEEA]">
              <CardTitle className="text-xs sm:text-sm font-bold text-neutral-900">Perlu tindakan Anda</CardTitle>
              {approvals>0&&<Link className="text-xs text-brand-red underline" href="/kotak-masuk?filter=PENDING_APPROVAL">Menunggu Persetujuan ({approvals})</Link>}
            </CardHeader>
            {user?.position&&pending===null&&<p role="status" className="px-4 py-2 text-sm text-amber-800">Daftar persetujuan belum dapat dimuat. Buka Kotak Masuk untuk mencoba kembali.</p>}
            {data.error&&<p role="status" className="px-4 py-2 text-sm text-amber-800">{data.error}</p>}
            {pendingActions.length === 0 ? (
              <div className="py-7 px-4 text-center text-xs text-neutral-500">
                {(data.error||(user?.position&&pending===null))?"Belum semua tugas dapat diperiksa.":"Tidak ada dokumen atau instruksi yang memerlukan tindakan Anda saat ini."}
              </div>
            ) : (
              <div className="max-h-[420px] overflow-y-auto divide-y divide-[#EEEEEA]">
                {pendingActions.map((action) => (
                  <Link
                    key={action.kind+action.id}
                    href={action.link}
                    className="grid grid-cols-1 md:grid-cols-[130px_1fr_auto] gap-2.5 items-center p-3 hover:bg-neutral-50/90 hover:translate-x-1 transition-all duration-200 text-xs"
                  >
                    <span className="font-mono text-neutral-500 text-[11px]">
                      {action.officialNumber || 'Belum bernomor'}
                    </span>
                    <div>
                      <div className="font-semibold text-neutral-900 line-clamp-1">{action.subject}</div>
                      <div className="text-[11px] text-neutral-500 line-clamp-1">
                        {action.typeName} &bull; {action.recipientText}
                      </div>
                    </div>
                    <div>
                      <Chip
                        variant={
                          action.kind === 'DISPOSISI'
                            ? 'blue'
                            : action.kind === 'PENGESAHAN'
                            ? 'amber'
                            : 'gray'
                        }
                      >
                        {action.status}
                      </Chip>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Card>
      </section>

      <h2 className="text-sm font-semibold text-neutral-700">Ringkasan persuratan</h2>
      {/* Ringkasan Kartu Counter (Dipadatkan dengan Efek Hover Cantik) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        <Link href="/surat?status=DRAFT" className="block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"><Card className="h-full group p-3 sm:p-3.5 border border-[#EEEEEA] relative overflow-hidden transition-all duration-300 hover:border-amber-300/80 hover:shadow-lg hover:-translate-y-1 cursor-pointer">
          <div className="absolute top-0 left-0 right-0 h-1 bg-transparent group-hover:bg-gradient-to-r group-hover:from-amber-400 group-hover:to-orange-500 transition-all duration-300" />
          <div className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider group-hover:text-amber-700 transition-colors">Draft Surat</div>
          <div className="text-2xl sm:text-3xl font-extrabold text-neutral-900 mt-1 transition-transform duration-200 group-hover:scale-105 origin-left">{data.draftCount}</div>
          <div className="text-[11px] text-neutral-400 mt-0.5">Belum bernomor</div>
        </Card></Link>
        <Link href="/surat?status=NUMBERED" className="block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"><Card className="h-full group p-3 sm:p-3.5 border border-[#EEEEEA] relative overflow-hidden transition-all duration-300 hover:border-emerald-300/80 hover:shadow-lg hover:-translate-y-1 cursor-pointer">
          <div className="absolute top-0 left-0 right-0 h-1 bg-transparent group-hover:bg-gradient-to-r group-hover:from-emerald-500 group-hover:to-teal-500 transition-all duration-300" />
          <div className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider group-hover:text-emerald-700 transition-colors">Nomor Aktif</div>
          <div className="text-2xl sm:text-3xl font-extrabold text-neutral-900 mt-1 transition-transform duration-200 group-hover:scale-105 origin-left">{data.numberedCount}</div>
          <div className="text-[11px] text-neutral-400 mt-0.5">Nomor resmi terbit</div>
        </Card></Link>
        <Link href="/surat?status=WAITING_SIGNATURE" className="block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"><Card className="h-full group p-3 sm:p-3.5 border border-[#EEEEEA] relative overflow-hidden transition-all duration-300 hover:border-blue-300/80 hover:shadow-lg hover:-translate-y-1 cursor-pointer">
          <div className="absolute top-0 left-0 right-0 h-1 bg-transparent group-hover:bg-gradient-to-r group-hover:from-blue-500 group-hover:to-indigo-500 transition-all duration-300" />
          <div className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider group-hover:text-blue-700 transition-colors">Pengesahan</div>
          <div className="text-2xl sm:text-3xl font-extrabold text-neutral-900 mt-1 transition-transform duration-200 group-hover:scale-105 origin-left">{data.waitingSignatureCount}</div>
          <div className="text-[11px] text-neutral-400 mt-0.5">Menunggu tanda tangan</div>
        </Card></Link>
        <Link href="/disposisi" className="block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"><Card className="h-full group p-3 sm:p-3.5 border border-[#EEEEEA] relative overflow-hidden transition-all duration-300 hover:border-purple-300/80 hover:shadow-lg hover:-translate-y-1 cursor-pointer">
          <div className="absolute top-0 left-0 right-0 h-1 bg-transparent group-hover:bg-gradient-to-r group-hover:from-purple-500 group-hover:to-pink-500 transition-all duration-300" />
          <div className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider group-hover:text-purple-700 transition-colors">Disposisi Aktif</div>
          <div className="text-2xl sm:text-3xl font-extrabold text-neutral-900 mt-1 transition-transform duration-200 group-hover:scale-105 origin-left">{data.activeDispositionsCount}</div>
          <div className="text-[11px] text-neutral-400 mt-0.5">Instruksi kedinasan berjalan</div>
        </Card></Link>
      </div>


    </div>
  );
}
