import { revalidatePath } from 'next/cache';
import { requireUser } from '@/server/auth';
import { readSigningReadiness, uploadCompanyStamp } from '@/server/signing-assets';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { StampForm } from '../../master-pengesahan/stamp-form';

async function publishStamp(form:FormData) {
  'use server';
  const user=await requireUser();
  const file=form.get('image');
  if(form.get('activate')!=='1')return {error:'Konfirmasi aktivasi stempel.'};
  if(!(file instanceof File) || !file.size)return {error:'Pilih gambar stempel PNG.'};
  try { await uploadCompanyStamp(user,file); }
  catch (error) { return {error:error instanceof Error?error.message:'Stempel belum dapat disimpan.'}; }
  revalidatePath('/admin/persuratan');
  revalidatePath('/');
  return {};
}

const dateTime=new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'});
const timestamp=(value:string)=>dateTime.format(new Date(value))+' WIB';

export async function AdminSigningSection({user,tab}:{user:Awaited<ReturnType<typeof requireUser>>;tab:'ttd'|'stempel'}) {
  const result=await readSigningReadiness(user).catch(()=>null);
  if(!result)return <p role="alert">Master Pengesahan belum dapat dimuat.</p>;
  const {signers,stamps}=result;
  const active=stamps.find(stamp=>stamp.is_active);
  return tab==='ttd' ? <Card className="overflow-hidden">
      <Table>
        <TableHeader><TableRow>{['Nama Pejabat','Jabatan','Unit','Ketersediaan TTD','Pembaruan'].map(label=><TableHead key={label} scope="col">{label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{signers.map(row=><TableRow key={row.id}>
          <TableCell>{row.full_name}</TableCell><TableCell>{row.position_name}</TableCell><TableCell>{row.unit_name}</TableCell>
          <TableCell><Chip variant={row.updated_at?'green':'gray'}>{row.updated_at?'Tersedia':'Belum tersedia'}</Chip></TableCell>
          <TableCell>{row.updated_at?timestamp(row.updated_at):'Tidak tersedia'}</TableCell>
        </TableRow>)}</TableBody>
      </Table>
      {!signers.length&&<p className="p-4 text-sm">Belum ada pejabat penandatangan aktif.</p>}
    </Card> : <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Stempel Perusahaan</h2><StampForm replace={!!active} save={publishStamp}/>
      </div>
      {active ? <div className="space-y-2">
        <img src={`/api/master-pengesahan?stempel=${active.version}`} alt="Pratinjau stempel perusahaan aktif" className="h-32 max-w-full rounded-lg border object-contain p-2"/>
        <p className="text-sm">Versi {active.version} · {timestamp(active.updated_at)} <Chip variant="green">Aktif</Chip></p>
      </div> : <p className="text-sm text-neutral-600">Belum ada stempel perusahaan aktif.</p>}
      {!!stamps.length&&<details className="rounded-lg border p-3">
        <summary className="cursor-pointer text-sm font-semibold">Riwayat Versi</summary>
        <ul className="mt-2 divide-y">{stamps.map(stamp=><li key={stamp.version} className="flex flex-wrap items-center gap-3 py-2 text-sm">
          <span>Versi {stamp.version} · {timestamp(stamp.updated_at)}</span>
          <Chip variant={stamp.is_active?'green':'gray'}>{stamp.is_active?'Aktif':'Nonaktif'}</Chip>
          <a className="text-brand-red underline" href={`/api/master-pengesahan?stempel=${stamp.version}`} target="_blank" rel="noreferrer">Lihat versi {stamp.version}</a>
        </li>)}</ul>
      </details>}
    </Card>;
}

