import Link from 'next/link';
import {getCurrentUserRoleAction} from '@/server/actions/auth';
import {PageHeader} from '@/components/ui/page-header';

const tabs=[['/surat','Surat Saya'],['/kotak-masuk','Kotak Masuk'],['/kotak-keluar','Kotak Keluar']] as const;

export async function CorrespondenceHeader({active}:{active:string}) {
 const role=await getCurrentUserRoleAction();
 return <>
  <PageHeader title="Persuratan" actions={!!role.positionCode && <div className="flex flex-wrap items-center gap-2">
   <Link className="rounded-full border px-3 py-2 text-sm" href="/surat/ambil-nomor">Ambil Nomor</Link>
   <details className="relative">
    <summary className="cursor-pointer list-none rounded-full bg-brand-red px-4 py-2 text-sm font-semibold text-white">+ Buat Surat</summary>
    <div className="absolute right-0 z-10 mt-1 grid w-48 gap-1 rounded-xl border bg-white p-2 text-sm shadow-lg">
     <Link className="rounded px-2 py-2 hover:bg-neutral-100" href="/surat/buat?jenis=internal">Internal</Link>
     <Link className="rounded px-2 py-2 hover:bg-neutral-100" href="/surat/buat?jenis=eksternal">Eksternal</Link>
     {role.canCreateBilling && <Link className="rounded px-2 py-2 hover:bg-neutral-100" href="/tagihan/buat">Pengantar Tagihan</Link>}
    </div>
   </details>
  </div>}/>
  <nav aria-label="Tab Persuratan" className="mb-4 flex flex-wrap gap-2">
   {tabs.map(([href,label])=><Link key={href} href={href} aria-current={href===active?'page':undefined}
    className={`rounded-full border px-3 py-2 text-sm ${href===active?'border-red-300 bg-red-50 text-brand-red':'bg-white text-neutral-700'}`}>{label}</Link>)}
  </nav>
 </>;
}
