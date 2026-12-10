import { RegisterPeriodPicker } from '@/components/letters/register-period-picker';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { Chip } from '@/components/ui/chip';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import { numberRegister, registerFilters } from '@/server/number-register';

export default async function NumberRegisterPage({searchParams}: {searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const query = new URLSearchParams();
  for (const [key,value] of Object.entries(await searchParams)) if(typeof value==='string') query.set(key,value);
  const filters = registerFilters(query);
  const page = Math.min(10000,Math.max(1,Math.trunc(Number(query.get('halaman'))||1)));
  query.delete('halaman');
  const pageUrl = (value:number) => '/register-nomor?'+new URLSearchParams([...query,['halaman',String(value)]]);
  const register = await numberRegister(query);
  const rows = await register.read((page-1)*50,51);
  const year=Number(new Intl.DateTimeFormat('en',{timeZone:'Asia/Jakarta',year:'numeric'}).format(new Date()));
  const years=Array.from(new Set([...Array.from({length:6},(_,i)=>year-i),...rows.flatMap(row=>row.year?[row.year]:[]),...(filters.p_year?[filters.p_year]:[])])).sort((a,b)=>b-a);
  const columnWidths = [48, 96, 200, 110, 138, 112, 158, 158, 210, 64, 64, 116];
  const centered = new Set([0, 1, 9, 10]);
  const searchLabel='Cari nomor atau perihal';
  const types=[{code:'',label:'Semua jenis'},{code:'IN',label:'Internal'},{code:'KRE',label:'Eksternal'},{code:'Tag',label:'Pengantar Tagihan'}];
  return <div className="min-w-0 space-y-3">
    <PageHeader
      title={register.isAdmin?'Riwayat Surat Bernomor':'Register Nomor Surat'}
      actions={
        <a href="/api/register-nomor" download
          className="btn-beauty btn-secondary-beauty inline-flex min-h-[44px] max-w-full items-center gap-2 rounded-full border border-[#E4E4E0] bg-white px-4 py-2 text-sm font-semibold text-neutral-800 shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red">
          <Download size={16} aria-hidden="true" className="shrink-0 text-brand-red"/>
          Ekspor Semua ke Excel
        </a>
      }
    />
    <nav aria-label="Jenis surat" className="flex flex-wrap gap-2">
      {types.map(type=>{
        const next=new URLSearchParams(query);
        if(type.code)next.set('jenis',type.code);
        else next.delete('jenis');
        const active=filters.p_type===type.code;
        return <Link key={type.code} href={'/register-nomor?'+next} aria-current={active?'page':undefined}
          className={`rounded-full border px-2.5 py-1.5 text-xs font-semibold ${active?'border-brand-red bg-red-50 text-brand-red':'border-neutral-200 bg-white text-neutral-700'}`}>{type.label}</Link>;
      })}
    </nav>
    <form className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1.4fr_auto]">
      <input type="hidden" name="jenis" value={filters.p_type}/>
      <Input name="q" className="min-h-0 h-9 text-xs" aria-label={searchLabel} placeholder={searchLabel} defaultValue={filters.p_search} />
      <RegisterPeriodPicker key={'bulan'+filters.p_month} kind="bulan" initial={filters.p_month}/>
      <RegisterPeriodPicker key={'tahun'+filters.p_year} kind="tahun" initial={filters.p_year} years={years}/>
      <Select name="status" className="min-h-0 h-9 text-xs" aria-label="Status nomor" defaultValue={filters.p_status}>
        <option value="">Semua status</option><option value="ISSUED">Diterbitkan</option><option value="CANCELLED">Batal</option>
      </Select>
      <Button type="submit" size="sm">Cari</Button>
    </form>
    <Card className="min-w-0 overflow-hidden">
      <div role="region" aria-label="Tabel nomor surat" tabIndex={0} className="max-w-full overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-brand-red">
        <table className="w-full text-left text-[13px] leading-5">
          <thead className="bg-neutral-100 text-xs">
            <tr>{register.columns.map((column,index)=><th scope="col" style={{minWidth:columnWidths[index]}}
              className={`px-3 py-2.5 align-middle font-semibold ${centered.has(index)?'text-center':''}`} key={column}>
              {index===1 ? <>Urutan<br/><span className="whitespace-nowrap">Penerbitan</span></> : column}
            </th>)}</tr>
          </thead>
          <tbody>
            {rows.slice(0,50).map((row,index)=><tr className="border-t even:bg-neutral-50/60" key={row.issuance_id}>
              {register.cells(row,(page-1)*50+index).map((cell,column)=><td className={`px-3 py-2.5 align-top ${centered.has(column)?'text-center tabular-nums':''} ${column===2||column===3?'whitespace-nowrap':'[overflow-wrap:anywhere]'}`} key={column}>
                {column===register.columns.length-1 ? <Chip className="px-2 py-0.5 text-xs" variant={cell==='Batal'?'gray':'green'}>{cell}</Chip> : cell??'Tidak tersedia'}
              </td>)}
            </tr>)}
          </tbody>
        </table>
      </div>
      {rows.length===0&&<p className="p-4">Tidak ada nomor surat sesuai pencarian.</p>}
    </Card>
    <nav className="flex flex-wrap gap-4 text-sm" aria-label="Halaman register">
      {page>1&&<Link href={pageUrl(page-1)}>Sebelumnya</Link>}
      {rows.length>50&&<Link href={pageUrl(page+1)}>Berikutnya</Link>}
    </nav>
  </div>;
}
