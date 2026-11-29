import Link from 'next/link';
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
  const columnWidths = [3, 6, 15, 8, 9, 6, 11, 12, 13, 4, 5, 8];
  const searchLabel='Cari nomor atau perihal';
  const types=[{code:'',label:'Semua jenis'},{code:'IN',label:'Internal'},{code:'KRE',label:'Eksternal'},{code:'Tag',label:'Pengantar Tagihan'}];
  return <div className="min-w-0 space-y-3">
    <PageHeader title={register.isAdmin?"Riwayat Surat Bernomor":"Register Nomor Surat"} actions={<Link className="text-sm text-brand-red underline" href="/api/register-nomor">Ekspor Semua ke Excel</Link>} />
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
      <Input name="bulan" className="min-h-0 h-9 text-xs" type="number" min={1} max={12} aria-label="Bulan penerbitan" placeholder="Bulan (1–12)" defaultValue={filters.p_month??''} />
      <Input name="tahun" className="min-h-0 h-9 text-xs" type="number" min={1900} max={9999} aria-label="Tahun penerbitan" placeholder="Tahun" defaultValue={filters.p_year??''} />
      <Select name="status" className="min-h-0 h-9 text-xs" aria-label="Status nomor" defaultValue={filters.p_status}>
        <option value="">Semua status</option><option value="ISSUED">Diterbitkan</option><option value="CANCELLED">Batal</option>
      </Select>
      <Button type="submit" size="sm">Cari</Button>
    </form>
    <Card className="min-w-0 overflow-hidden">
      <table role="table" className="block w-full table-fixed text-left text-[11px] leading-tight xl:table">
        <colgroup className="hidden xl:table-column-group">
          {columnWidths.map((width,index)=><col key={index} style={{width:`${width}%`}}/>)}
        </colgroup>
        <thead role="rowgroup" className="sr-only bg-neutral-100 xl:not-sr-only xl:table-header-group">
          <tr role="row">{register.columns.map(column=><th role="columnheader" scope="col" className="px-1.5 py-2 font-semibold [overflow-wrap:anywhere]" key={column}>{column}</th>)}</tr>
        </thead>
        <tbody role="rowgroup" className="block xl:table-row-group">
          {rows.slice(0,50).map((row,index)=><tr role="row" className="grid grid-cols-2 gap-x-2 border-t px-2 py-1 even:bg-neutral-50/60 sm:grid-cols-3 xl:table-row xl:p-0" key={row.issuance_id}>
            {register.cells(row,(page-1)*50+index).map((cell,column)=><td role="cell" className="min-w-0 px-1.5 py-1.5 align-top [overflow-wrap:anywhere]" key={column}>
              <span aria-hidden="true" className="mb-0.5 block font-semibold text-neutral-600 xl:hidden">{register.columns[column]}</span>
              {column===register.columns.length-1 ? <Chip className="px-1.5 py-0.5 text-[10px] !whitespace-normal" variant={cell==='Batal'?'gray':'green'}>{cell}</Chip> : cell??'—'}
            </td>)}
          </tr>)}
        </tbody>
      </table>
      {rows.length===0&&<p className="p-4">Tidak ada nomor surat sesuai pencarian.</p>}
    </Card>
    <nav className="flex flex-wrap gap-4 text-sm" aria-label="Halaman register">
      {page>1&&<Link href={pageUrl(page-1)}>Sebelumnya</Link>}
      {rows.length>50&&<Link href={pageUrl(page+1)}>Berikutnya</Link>}
    </nav>
  </div>;
}
