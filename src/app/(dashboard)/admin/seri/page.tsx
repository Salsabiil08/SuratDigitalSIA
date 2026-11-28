import {AccessDenied} from '@/components/ui/access-denied';
import { getMasterSeri } from '@/server/admin';
import { getCurrentUser } from '@/server/auth';
import { redirect } from 'next/navigation';
import { PageHeader } from '@/components/ui/page-header';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { Chip } from '@/components/ui/chip';
import { buildOfficialNumber } from '@/domain/numbering';

export const dynamic = 'force-dynamic';

export default async function AdminSeriPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  if (!user.isSuperAdmin) return <AccessDenied/>;

  const { types, series } = await getMasterSeri();

  const exampleDate=new Date();
  const fallbackTypes=types;
  const fallbackSeries=series;

  return (
    <div className="flex flex-col gap-3.5 sm:gap-4 w-full">
      <PageHeader
        title="Master Jenis & Seri Penomoran"
        className="pb-0"

      />

      {/* Tabel Jenis Surat */}
      <Card className="overflow-hidden border border-[#EEEEEA]">
        <CardHeader className="py-2.5 px-4 border-b border-[#EEEEEA]">
          <CardTitle className="text-sm font-bold">Jenis Surat Resmi ({fallbackTypes.length})</CardTitle>
          <p className="text-[11px] text-neutral-500 mt-0.5">
            Jenis surat menentukan persetujuan, penomoran, dan tanda tangan yang diperlukan.
          </p>
        </CardHeader>
        <div className="min-w-0">
          <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Kode</TableHead>
              <TableHead>Nama Jenis Surat</TableHead>
              <TableHead>Kategori</TableHead>
              <TableHead>Dasar Penentu Seri</TableHead>
              <TableHead>Wajib Lampiran</TableHead>
              <TableHead>Jml Tanda Tangan</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {fallbackTypes.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="font-mono font-bold text-neutral-900">{t.code}</TableCell>
                <TableCell className="font-medium">{t.name}</TableCell>
                <TableCell>
                  <Chip variant={t.category === 'BILLING' ? 'amber' : t.category === 'EXTERNAL' ? 'blue' : 'gray'}>
                    {({INTERNAL:'Internal',EXTERNAL:'Eksternal',BILLING:'Pengantar Tagihan'} as Record<string,string>)[t.category]||t.category}
                  </Chip>
                </TableCell>
                <TableCell className="text-xs text-neutral-600">
                  {t.seriesBasis === 'SIGNER_POSITION' ? 'Jabatan Penandatangan' : 'Unit Pembuat'}
                </TableCell>
                <TableCell>
                  <span className="text-xs">{t.requiredAttachment ? 'Wajib' : 'Opsional'}</span>
                </TableCell>
                <TableCell>
                  <span className="font-semibold text-xs">{t.defaultSignatureCount} orang</span>
                </TableCell>
                <TableCell>
                  <Chip variant={t.isActive ? 'green' : 'gray'}>
                    {t.isActive ? 'Aktif' : 'Nonaktif'}
                  </Chip>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </div>
      </Card>

      {/* Tabel Seri Penomoran */}
      <Card className="overflow-hidden border border-[#EEEEEA]">
        <CardHeader className="py-2.5 px-4 border-b border-[#EEEEEA]">
          <CardTitle className="text-sm font-bold">Pola Seri Penomoran Resmi ({fallbackSeries.length})</CardTitle>
          <p className="mt-1 text-xs text-neutral-600">Contoh memakai urutan 1 dan tanggal hari ini (WIB).</p>
          <dl className="mt-3 grid gap-x-4 gap-y-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries({
              '{URUT}':'Urutan penerbitan dalam seri dan tahun (minimal tiga digit)',
              '{TGL}':'Tanggal penerbitan dalam dua digit',
              '{BLN}':'Bulan penerbitan dalam dua digit',
              '{THN}':'Tahun penerbitan dalam empat digit',
              '{UNIT}':'Kode unit pembuat surat',
              '{JABATAN}':'Kode jabatan penandatangan',
              '{JENIS}':'Kode jenis surat',
            }).map(([token,description])=><div key={token}>
              <dt className="inline font-mono font-semibold">{token}</dt>{' '}
              <dd className="inline text-neutral-600">{description}</dd>
            </div>)}
          </dl>
        </CardHeader>
        <div className="min-w-0">
          <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Jenis Surat</TableHead>
              <TableHead>Pola Format Nomor Resmi</TableHead>
              <TableHead>Contoh Nomor Surat</TableHead>
              <TableHead>Lingkup Unit / Jabatan</TableHead>
              <TableHead>Status Seri</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {fallbackSeries.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="font-medium text-neutral-900">{s.letterTypeName}</TableCell>
                <TableCell className="font-mono text-xs font-semibold text-neutral-800 bg-neutral-50/60 p-2 rounded">
                  {s.pattern}
                </TableCell>
                <TableCell className="font-mono text-xs font-semibold">
                  {buildOfficialNumber({pattern:s.pattern,sequence:1,issuedAt:exampleDate,unit:s.unitCode,position:s.positionCode,type:types.find(type=>type.id===s.letterTypeId)?.code})}
                </TableCell>
                <TableCell className="text-xs text-neutral-600">
                  {s.positionCode ? `Jabatan: ${s.positionCode}` : s.unitCode ? `Unit: ${s.unitCode}` : '-'}
                </TableCell>
                <TableCell>
                  <Chip variant={s.status === 'ACTIVE' ? 'green' : 'gray'}>
                    {s.status === 'ACTIVE' ? 'Aktif' : 'Nonaktif'}
                  </Chip>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </div>
      </Card>
    </div>
  );
}

