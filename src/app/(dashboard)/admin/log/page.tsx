import {AccessDenied} from '@/components/ui/access-denied';
import { displayLabel } from '@/domain/display-labels';
import { getAuditLogs } from '@/server/admin';
import { getCurrentUser } from '@/server/auth';
import { redirect } from 'next/navigation';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { Chip, ChipVariant } from '@/components/ui/chip';

function getActionChip(action: string): { variant: ChipVariant; label: string } {
  switch (action) {
    case 'NUMBER_ISSUED':
    case 'NUMBER_ALLOCATED':
      return { variant: 'green', label: 'Nomor Diterbitkan' };
    case 'APPROVE':
    case 'APPROVED':
      return { variant: 'blue', label: 'Persetujuan' };
    case 'REQUEST_REVISION':
      return { variant: 'amber', label: 'Revisi Diminta' };
    case 'REJECT':
      return { variant: 'red', label: 'Ditolak' };
    case 'LETTER_CANCELLED':
      return { variant: 'red', label: 'Pembatalan' };
    case 'CREATE_DRAFT':
      return { variant: 'gray', label: 'Buat Draft' };
    default:
      return { variant: 'gray', label: displayLabel(action) };
  }
}

export const dynamic = 'force-dynamic';

const actions = [
  {value:'nomor', label:'Nomor Diterbitkan', codes:['NUMBER_ISSUED','NUMBER_ALLOCATED']},
  {value:'persetujuan', label:'Persetujuan', codes:['APPROVE','APPROVED']},
  {value:'revisi', label:'Revisi Diminta', codes:['REQUEST_REVISION']},
  {value:'pembatalan', label:'Pembatalan', codes:['LETTER_CANCELLED']},
];

export default async function AdminLogPage({searchParams}:{searchParams:Promise<{q?:string; aksi?:string; hari?:string}>}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (!user.isSuperAdmin) return <AccessDenied/>;

  const params=await searchParams;
  const search=typeof params.q==='string'?params.q.trim().slice(0,150):'';
  const action=actions.find(item=>item.value===params.aksi);
  const days=params.hari==='7'?7:params.hari==='30'?30:undefined;
  const logs = await getAuditLogs({search,actions:action?.codes,days});

  return (
    <div className="flex flex-col gap-3.5 sm:gap-4 w-full">
      <PageHeader
        title="Riwayat Aktivitas"
        className="pb-0"
      />

      {/* Filter Bar */}
      <form action="/admin/log" className="flex flex-wrap gap-2.5 items-center">
        <input
          type="search" name="q" aria-label="Cari riwayat aktivitas" defaultValue={search}
          placeholder="Cari aktivitas, pengguna, atau nomor surat..."
          className="flex-1 w-full min-w-0 sm:min-w-[240px] min-h-[38px] px-3 py-1.5 text-xs sm:text-sm bg-white border border-[#C9C9C3] rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-brand-red/20 focus:border-brand-red"
        />
        <select name="aksi" aria-label="Aksi" defaultValue={action?.value||''} className="min-h-[38px] rounded-lg border border-[#C9C9C3] bg-white px-3 text-sm">
          <option value="">Semua aksi</option>
          {actions.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
        <select name="hari" aria-label="Periode" defaultValue={days||''} className="min-h-[38px] rounded-lg border border-[#C9C9C3] bg-white px-3 text-sm">
          <option value="">Semua riwayat</option>
          <option value="7">7 hari terakhir</option>
          <option value="30">30 hari terakhir</option>
        </select>
        <Button type="submit" size="sm">Cari</Button>
      </form>

      {/* Tabel Log History / Empty State (Scroll Internal Bila Data Panjang) */}
      {logs.length === 0 ? (
        <Card className="p-8 text-center text-neutral-500 space-y-2 border border-[#EEEEEA]">
          <div className="text-2xl text-neutral-400">📜</div>
          <div className="text-sm font-semibold text-neutral-800">
            Tidak ada aktivitas yang sesuai
          </div>
          <p className="text-xs text-neutral-500 max-w-md mx-auto">
            Coba kata kunci, aksi, atau periode lain.
          </p>
        </Card>
      ) : (
        <Card className="overflow-hidden border border-[#EEEEEA]">
          <div className="overflow-x-auto max-h-[calc(100vh-250px)] overflow-y-auto">
            <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Waktu (WIB)</TableHead>
                <TableHead>Pengguna</TableHead>
                <TableHead>Aksi</TableHead>
                <TableHead>Surat / Nomor Resmi</TableHead>
                <TableHead>Keterangan</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.map((log) => {
                const chip = getActionChip(log.action);
                const dateStr = new Date(log.occurredAt).toLocaleString('id-ID', {
                  timeZone: 'Asia/Jakarta',
                  dateStyle: 'medium',
                  timeStyle: 'short',
                });

                return (
                  <TableRow key={log.id}>
                    <TableCell className="text-xs text-neutral-500 whitespace-nowrap">
                      {dateStr}
                    </TableCell>
                    <TableCell className="font-semibold text-neutral-900 text-sm">
                      {log.actorName}
                    </TableCell>
                    <TableCell>
                      <Chip variant={chip.variant}>{chip.label}</Chip>
                    </TableCell>
                    <TableCell>
                      <div className="font-mono text-xs font-semibold text-neutral-800">
                        {log.officialNumber || 'Belum Bernomor'}
                      </div>
                      {log.letterSubject && (
                        <div className="text-xs text-neutral-500 truncate max-w-xs mt-0.5">
                          {log.letterSubject}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-neutral-600 max-w-sm">
                      {log.reason || displayLabel(log.action)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          </div>
        </Card>
      )}

      <div className="text-xs text-neutral-400">
        Riwayat yang sudah tersimpan tidak dapat diubah atau dihapus. Isi dokumen tidak ditampilkan di sini.
      </div>
    </div>
  );
}
