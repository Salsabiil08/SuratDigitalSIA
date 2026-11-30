import Link from 'next/link';
import { Activity, Ban, FileCheck2, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Field, Input, Select } from '@/components/ui/field';
import { PageHeader } from '@/components/ui/page-header';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { MonitoringChart } from '@/components/admin/monitoring-charts';
import { monitoringFilters, processLabels, readAdminMonitoring, type ChartPoint, type MonitoringFilters } from '@/server/admin-monitoring';

const actionNames:Record<string,string>={
  ISSUE_NUMBER:'Nomor resmi diterbitkan',NUMBER_ISSUED:'Nomor resmi diterbitkan',
  MANUAL_NUMBER_RESERVED:'Nomor manual dicadangkan',CANCELLATION_EXECUTED:'Pembatalan surat selesai',
  CANCELLATION_REQUESTED:'Pembatalan surat diajukan',LETTERHEAD_PUBLISHED:'Kop surat diaktifkan',
  COMPANY_STAMP_PUBLISHED:'Versi stempel diaktifkan',SIGNING_ASSET_SAVED:'Aset pengesahan diperbarui',
  PAYMENT_ACCOUNT_SAVED:'Master rekening diperbarui',BANK_SAVED:'Master bank diperbarui',
};
const formatTime=new Intl.DateTimeFormat('id-ID',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Jakarta'});

export async function AdminMonitoringDashboard({params}:{params:Record<string,string|string[]|undefined>}) {
  const filters=monitoringFilters(params);
  const processHistory=filters.detail==='proses';
  const data=await readAdminMonitoring(filters).catch(()=>null);
  if(!data)return <div className="space-y-4"><PageHeader title="Dashboard Super Admin"/>
    <Card className="p-4"><p role="alert">Data pemantauan belum dapat dimuat.</p><Link className="text-brand-red underline" href="/">Coba kembali</Link></Card></div>;
  const link=(change:Partial<MonitoringFilters>={},anchor='riwayat')=>{
    const query=new URLSearchParams();
    const next={...filters,halaman:1,...change};
    for(const [key,value] of Object.entries(next))if(value&&!(key==='halaman'&&value===1))query.set(key,String(value));
    return `/${query.size?'?'+query:''}${anchor?'#'+anchor:''}`;
  };
  const chart=(points:ChartPoint[],action:(point:ChartPoint)=>Partial<MonitoringFilters>)=>points.map(point=>({...point,href:link(action(point))}));
  const kpis=[
    {title:'Total Surat Bernomor',count:data.kpis.total,icon:FileText,href:link({detail:''})},
    {title:'Nomor Aktif',count:data.kpis.active,icon:FileCheck2,href:link({nomor:'aktif',detail:''})},
    {title:'Nomor Batal',count:data.kpis.cancelled,icon:Ban,href:link({nomor:'batal',detail:''})},
    {title:'Menunggu Persetujuan',count:data.kpis.pending,icon:Activity,href:link({proses:'IN_REVIEW',detail:'proses'})},
  ];
  const monthFilter=(point:ChartPoint)=>{
    const year=Number(point.key.slice(0,4));
    const month=Number(point.key.slice(5));
    const start=point.key+'-01';
    const end=point.key+'-'+new Date(Date.UTC(year,month,0)).getUTCDate();
    return {from:filters.from>start?filters.from:start,to:filters.to&&filters.to<end?filters.to:end};
  };
  return <div className="min-w-0 space-y-3">
    <PageHeader title="Dashboard Super Admin"/>
    <Card className="p-3">
      <form key={[filters.from,filters.to,filters.unit,filters.jenis].join("|")} action="/" className="grid items-end gap-2 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1.15fr_1.3fr_auto]">
        <Field label="Dari tanggal" htmlFor="monitor-from"><Input id="monitor-from" name="from" type="date" defaultValue={filters.from} className="text-xs"/></Field>
        <Field label="Sampai tanggal" htmlFor="monitor-to"><Input id="monitor-to" name="to" type="date" defaultValue={filters.to} className="text-xs"/></Field>
        <Field label="Unit" htmlFor="monitor-unit"><Select id="monitor-unit" name="unit" defaultValue={filters.unit} className="text-xs"><option value="">Semua unit</option>{data.unitOptions.map(unit=><option key={unit.key} value={unit.key}>{unit.label}</option>)}</Select></Field>
        <Field label="Jenis surat" htmlFor="monitor-type"><Select id="monitor-type" name="jenis" defaultValue={filters.jenis} className="text-xs"><option value="">Semua jenis</option>{data.typeOptions.map(type=><option key={type.key} value={type.key}>{type.label}</option>)}</Select></Field>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit">Terapkan</Button>
          <Link className="whitespace-nowrap text-xs font-semibold text-brand-red underline" href="/">Reset filter</Link>
        </div>
      </form>
      {(filters.nomor||filters.proses)&&<p className="mt-2 text-xs text-neutral-600">
        Filter pilihan: {filters.nomor?filters.nomor==='aktif'?'Nomor aktif':'Nomor batal':''}{filters.nomor&&filters.proses?' · ':''}{filters.proses?processLabels[filters.proses]:''}.{' '}
        <Link href={link({nomor:'',proses:'',detail:''},'')} className="font-semibold text-brand-red underline">Hapus filter pilihan</Link>
      </p>}
    </Card>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {kpis.map(({title,count,icon:Icon,href})=><Link key={title} href={href} className="block min-w-0 rounded-xl">
        <Card className="flex h-full items-start justify-between gap-1 p-3 hover:border-red-200">
          <div><p className="text-xs font-semibold text-neutral-600">{title}</p><p className="mt-1 text-2xl font-bold tabular-nums">{count.toLocaleString('id-ID')}</p></div>
          <span className="rounded-lg bg-red-50 p-1.5 text-brand-red"><Icon size={15} aria-hidden="true"/></span>
        </Card>
      </Link>)}
    </div>
    <div className="grid gap-3 lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)]">
      <MonitoringChart title="Tren Penerbitan Surat" kind="line" points={chart(data.trend,point=>({...monthFilter(point),detail:''}))}/>
      <MonitoringChart title="Komposisi Jenis Surat" kind="donut" points={chart(data.composition,point=>({jenis:point.key,detail:''}))}/>
    </div>
    <div className="grid gap-3 lg:grid-cols-2">
      <MonitoringChart title="Surat per Unit" kind="horizontal" points={chart(data.units,point=>({unit:point.key,detail:''}))}/>
      <MonitoringChart title="Status Proses Surat" description="Periode berdasarkan tanggal pembuatan surat." kind="process" points={chart(data.process,point=>({proses:point.key,detail:'proses'}))}/>
    </div>
    <div className="grid gap-3 lg:grid-cols-2">
      <Card className="p-4">
        <h2 className="text-sm font-semibold">Kesiapan Administrasi Sistem</h2>
        <ul className="mt-2 divide-y">{data.readiness.map(item=><li key={item.label} className="flex flex-wrap items-center justify-between gap-1 py-2 text-xs">
          <Link href={item.href} className="font-semibold text-brand-red underline">{item.label}</Link>
          <span>{item.summary}</span>
        </li>)}</ul>
      </Card>
      <Card className="p-4">
        <div className="flex flex-wrap justify-between gap-2">
          <h2 className="text-sm font-semibold">Aktivitas Sistem Terbaru</h2>
          <Link href="/admin/log" className="text-xs font-semibold text-brand-red underline">Lihat log</Link>
        </div>
        <ul className="mt-2 divide-y">{data.activity.map(item=><li key={item.id} className="flex flex-wrap justify-between gap-1 py-2 text-xs">
          <span>{actionNames[item.action]||String(item.action).toLowerCase().replaceAll('_',' ')}</span>
          <time dateTime={item.occurred_at} className="text-neutral-600">{formatTime.format(new Date(item.occurred_at))} WIB</time>
        </li>)}</ul>
        {!data.activity.length&&<p className="mt-3 text-xs text-neutral-600">Belum ada aktivitas sistem.</p>}
      </Card>
    </div>
    <Card id="riwayat" className="min-w-0 scroll-mt-4 p-4">
      <div className="mb-2 flex flex-wrap justify-between gap-2">
        <h2 className="text-sm font-semibold">{processHistory?`Riwayat Proses · ${processLabels[filters.proses]||'Semua status'}`:'Riwayat Penerbitan Terbaru'}</h2>
        <Link href={'/register-nomor'+(filters.jenis?'?jenis='+filters.jenis:'')} className="text-xs font-semibold text-brand-red underline">Buka Register Nomor</Link>
      </div>
      <Table className="w-full min-w-[620px] table-fixed text-left text-xs">
        <TableHeader><TableRow>{['Nomor surat',processHistory?'Dibuat':'Diterbitkan','Jenis surat','Unit','Status'].map(label=><TableHead scope="col" key={label} className="px-2 py-2 normal-case [overflow-wrap:anywhere]">{label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{data.rows.map(row=><TableRow key={row.id}>
          <TableCell className="px-2 py-2 [overflow-wrap:anywhere]">{row.number?<Link className="text-brand-red underline" href={'/register-nomor?'+new URLSearchParams({q:row.number})}>{row.number}</Link>:'—'}</TableCell>
          <TableCell className="px-2 py-2 [overflow-wrap:anywhere]">{row.date}</TableCell>
          <TableCell className="px-2 py-2 [overflow-wrap:anywhere]">{row.typeName}</TableCell>
          <TableCell className="px-2 py-2 [overflow-wrap:anywhere]">{row.unitName}</TableCell>
          <TableCell className="px-2 py-2"><Chip className="!whitespace-normal [overflow-wrap:anywhere]" variant={row.status==='batal'?'gray':processHistory?'blue':'green'}>{row.label}</Chip></TableCell>
        </TableRow>)}</TableBody>
      </Table>
      {!data.rows.length&&<p className="py-4 text-xs text-neutral-600">Tidak ada riwayat yang sesuai dengan filter.</p>}
      {data.pages>1&&<nav aria-label="Halaman riwayat dashboard" className="mt-3 flex items-center gap-3 text-xs">
        {data.page>1&&<Link className="text-brand-red underline" href={link({halaman:data.page-1})}>Sebelumnya</Link>}
        <span>{data.page} dari {data.pages}</span>
        {data.page<data.pages&&<Link className="text-brand-red underline" href={link({halaman:data.page+1})}>Berikutnya</Link>}
      </nav>}
    </Card>
  </div>;
}
