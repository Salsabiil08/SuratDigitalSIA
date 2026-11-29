import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/server/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { assertAssetOwner, readSigningReadiness, saveSigningAsset, uploadCompanyStamp } from '@/server/signing-assets';
import { PageHeader } from '@/components/ui/page-header';
import { Card } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/field';
import { Chip } from '@/components/ui/chip';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { StampForm } from './stamp-form';
import { Button } from '@/components/ui/button';

async function save(form: FormData) {
  'use server';
  const user=await requireUser();
  const kind=form.get('kind');
  const file=form.get('image');
  if((kind!=='SIGNATURE'&&kind!=='STAMP')||!(file instanceof File)||!file.size) throw new Error('Pilih berkas PNG.');
  await saveSigningAsset(user,kind,file);
  revalidatePath('/master-pengesahan');
}

async function publishStamp(form:FormData) {
  'use server';
  const user=await requireUser();
  const file=form.get('image');
  if(form.get('activate')!=='1')return {error:'Konfirmasi aktivasi stempel.'};
  if(!(file instanceof File) || !file.size)return {error:'Pilih gambar stempel PNG.'};
  try { await uploadCompanyStamp(user,file); }
  catch (error) { return {error:error instanceof Error?error.message:'Stempel belum dapat disimpan.'}; }
  revalidatePath('/master-pengesahan');
  revalidatePath('/');
  return {};
}

const dateTime=new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'});
const timestamp=(value:string)=>dateTime.format(new Date(value))+' WIB';

async function AdminSigning({user,tab}:{user:Awaited<ReturnType<typeof requireUser>>;tab:string}) {
  const result=await readSigningReadiness(user).catch(()=>null);
  if(!result)return <p role="alert">Master Pengesahan belum dapat dimuat.</p>;
  const {signers,stamps}=result;
  const active=stamps.find(stamp=>stamp.is_active);
  return <div className="space-y-4">
    <PageHeader title="Master Pengesahan"/>
    <nav aria-label="Master Pengesahan" className="flex flex-wrap gap-2">
      {[['ttd','Tanda Tangan'],['stempel','Stempel']].map(([key,label])=><Link key={key} href={`/master-pengesahan?tab=${key}`}
        aria-current={tab===key?'page':undefined} className={`rounded-full border px-3 py-2 text-sm font-semibold ${tab===key?'border-brand-red bg-red-50 text-brand-red':'bg-white text-neutral-700'}`}>{label}</Link>)}
    </nav>
    {tab==='ttd' ? <Card className="overflow-hidden">
      <Table>
        <TableHeader><TableRow>{['Nama Pejabat','Jabatan','Unit','Ketersediaan TTD','Pembaruan'].map(label=><TableHead key={label} scope="col">{label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{signers.map(row=><TableRow key={row.id}>
          <TableCell>{row.full_name}</TableCell><TableCell>{row.position_name}</TableCell><TableCell>{row.unit_name}</TableCell>
          <TableCell><Chip variant={row.updated_at?'green':'gray'}>{row.updated_at?'Tersedia':'Belum tersedia'}</Chip></TableCell>
          <TableCell>{row.updated_at?timestamp(row.updated_at):'—'}</TableCell>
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
    </Card>}
  </div>;
}

export default async function MasterSigningPage({searchParams}:{searchParams:Promise<{tab?:string}>}) {
  const user=await requireUser();
  if(user.isSuperAdmin)return <AdminSigning user={user} tab={(await searchParams).tab==='stempel'?'stempel':'ttd'}/>;
  try { assertAssetOwner(user); } catch { return <p>Akun tidak berwenang mengelola aset pengesahan.</p>; }
  const {data,error}=await createAdminClient().from('official_signing_assets')
    .select('kind,updated_at').eq('owner_id',user.id);
  if(error) return <p>Aset belum dapat dimuat.</p>;
  return <div className="space-y-4">
    <PageHeader title="Master Pengesahan"/>
    {(['SIGNATURE','STAMP'] as const).map(kind=>{
      const label=kind==='SIGNATURE'?'Tanda Tangan':'Stempel Pribadi (alur lama)';
      const asset=data.find(row=>row.kind===kind);
      return <Card className="p-4" key={kind}>
        {kind==='SIGNATURE'&&asset&&<img src="/api/master-pengesahan" alt="Pratinjau tanda tangan saya" className="mb-3 h-24 max-w-full rounded-lg border object-contain p-2"/>}
        <form action={save} className="space-y-3">
          <input type="hidden" name="kind" value={kind}/>
          <Field label={label} htmlFor={kind}>
            <Input id={kind} name="image" type="file" accept="image/png" required/>
          </Field>
          <p className="text-sm">{asset?'Aset tersedia. Unggah PNG untuk mengganti.':'Belum ada aset. Unggah PNG maksimal 512 KB.'}</p>
          <Button type="submit">Simpan {label}</Button>
        </form>
      </Card>;
    })}
  </div>;
}
