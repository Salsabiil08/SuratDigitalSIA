import Link from 'next/link';
import {getCurrentUserRoleAction} from '@/server/actions/auth';

const tabs=[['/surat','Surat Saya'],['/kotak-masuk','Kotak Masuk'],['/kotak-keluar','Kotak Keluar']] as const;

export function CorrespondenceActions() {
 return <div className="flex flex-wrap items-center gap-2">
   <Link className="inline-flex min-h-9 items-center rounded-full border bg-white px-3 text-xs font-semibold" href="/surat/ambil-nomor" title="Untuk surat yang sudah dibuat di Word atau PDF">Ambil Nomor</Link>
   <Link className="inline-flex min-h-9 items-center rounded-full bg-brand-red px-3.5 text-xs font-semibold text-white" href="/surat/buat" title="Buat dokumen baru di SIADocs">+ Buat Surat</Link>
  </div>;
}

export async function CorrespondenceHeader({active}:{active:string}) {
 const role=await getCurrentUserRoleAction();
 return <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
  <nav aria-label="Tab Persuratan" className="flex flex-wrap gap-2">
   {tabs.map(([href,label])=><Link key={href} href={href} aria-current={href===active?'page':undefined}
    className={`rounded-full border px-3 py-2 text-sm ${href===active?'border-red-300 bg-red-50 text-brand-red':'bg-white text-neutral-700'}`}>{label}</Link>)}
  </nav>
  {!!role.positionCode && <CorrespondenceActions/>}
 </div>;
}
