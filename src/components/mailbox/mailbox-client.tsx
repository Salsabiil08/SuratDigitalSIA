'use client';
import {ActionNotice} from "@/components/ui/action-notice";
import React,{useEffect,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {MailboxFolder,MailboxData,MailboxQuery,MAILBOX_FILTERS,MailboxFilter,mailboxHref,mailboxPath,mailboxDate,recipientSummary} from '@/domain/mailbox';
import {receiveInternalLetterAction} from '@/server/actions/delivery';
import {PageHeader} from '@/components/ui/page-header';
import {Card} from '@/components/ui/card';
import {Input,Select} from '@/components/ui/field';
import type {PendingApprovalData} from '@/server/actions/approvals';
import {Button} from '@/components/ui/button';
export function MailboxClient({folder,data,query,approvals=[],showApprovals=false,approvalsOnly=false}:{folder:MailboxFolder;data:MailboxData;query:MailboxQuery;approvals?:PendingApprovalData[];showApprovals?:boolean;approvalsOnly?:boolean}){
 const router=useRouter();const[busy,setBusy]=useState<string|null>(null);const[error,setError]=useState('');const[message,setMessage]=useState('');
 const title=folder==='INBOX'?'Kotak Masuk':'Kotak Keluar';const base=mailboxPath(folder);const items=query.type&&query.type!=='INTERNAL'?[]:data.items;
 const q=query.q.toLocaleLowerCase('id-ID');
 const waiting=approvalsOnly||query.filter==='ALL'?[...new Map(approvals.map(item=>[item.letterId,item])).values()].filter(item=>
   (!query.type||item.typeCategory===query.type)&&[item.subject,item.senderName].some(value=>value.toLocaleLowerCase('id-ID').includes(q))&&!items.some(letter=>letter.letter_id===item.letterId)):[];
 useEffect(()=>{try{if(sessionStorage.getItem('siadocs-mailbox-refresh')===base){sessionStorage.removeItem('siadocs-mailbox-refresh');router.refresh();}}catch{}const refresh=()=>{if(document.visibilityState==='visible')router.refresh();};const timer=window.setInterval(()=>{if(!busy&&navigator.onLine)refresh();},15000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};},[router,base,busy]);
 async function receive(id:string){setBusy(id);setError('');setMessage('');try{const r=await receiveInternalLetterAction(id);if(!r.success)throw new Error(r.error);setMessage('Penerimaan Anda telah dicatat.');router.refresh();}catch(e){setError(e instanceof Error?e.message:'Penerimaan belum dapat dicatat.');}finally{setBusy(null);}}
 return <div className="max-w-6xl w-full space-y-4">
  <PageHeader title={title} actions={<Button variant="secondary" onClick={()=>router.refresh()}>Perbarui</Button>}/>
  {error&&<ActionNotice>{error}</ActionNotice>}{message&&<ActionNotice kind="success">{message}</ActionNotice>}
  <form action={base} method="get" className="grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
   <Input type="search" name="q" aria-label="Cari perihal, nomor atau pengirim" placeholder="Cari perihal, nomor atau pengirim" defaultValue={query.q} maxLength={100} className="col-span-2 h-9 min-h-0 text-xs lg:col-span-1"/>
    <Select name="filter" aria-label="Status surat" className="h-9 min-h-0 text-xs" defaultValue={approvalsOnly?'PENDING_APPROVAL':query.filter} onChange={e=>e.currentTarget.form?.requestSubmit()}>
      {Object.entries(MAILBOX_FILTERS).map(([key,label])=><option key={key} value={key}>{key==='ALL'?'Semua status':label}</option>)}
      {showApprovals&&<option value="PENDING_APPROVAL">Menunggu Persetujuan</option>}
    </Select>
    <Select name="jenis" aria-label="Jenis surat" className="h-9 min-h-0 text-xs" defaultValue={query.type||''} onChange={e=>e.currentTarget.form?.requestSubmit()}>
      <option value="">Semua jenis surat</option><option value="INTERNAL">Internal</option>
      {showApprovals&&<><option value="EXTERNAL">Eksternal</option><option value="BILLING">Surat Pengantar Tagihan</option></>}
    </Select>
    <div className="col-span-2 justify-self-end lg:col-span-1"><Button type="submit" size="sm">Cari</Button></div>
  </form>
  {waiting.map(item=><Card key={item.letterId} className="flex flex-wrap items-center justify-between gap-2 p-4"><div><h2 className="font-semibold break-words">{item.subject}</h2><p className="text-sm text-neutral-600">Menunggu Persetujuan · {item.letterType} · {item.senderName}</p></div><Link className="text-sm text-brand-red underline" href={'/surat/'+encodeURIComponent(item.letterId)}>Buka Surat</Link></Card>)}
  {items.length===0?(waiting.length===0&&<Card className="p-6 text-sm text-neutral-600">{query.q||query.filter!=='ALL'?'Tidak ada surat yang sesuai pencarian atau filter ini.':'Belum ada surat resmi di '+title.toLowerCase()+'.'}</Card>):<div className="space-y-3">{items.map(item=>{
   const summary=recipientSummary(item.recipients);
   return <Card key={item.dispatch_id} className="p-4 sm:p-5 space-y-3">
    <div className="flex flex-col sm:flex-row sm:justify-between gap-2"><div className="min-w-0"><h2 className="font-bold break-words">{item.subject}</h2><p className="text-sm font-mono break-all">{item.official_number}</p><p className="text-sm text-neutral-600">Pengirim: {item.sender_name || "Belum tercatat"}</p></div><Link prefetch={false} className="text-brand-red underline text-sm shrink-0" onClick={()=>{try{sessionStorage.setItem('siadocs-mailbox-refresh',base);}catch{}}} href={`/surat/${encodeURIComponent(item.letter_id)}?asal=${base.slice(1)}`}>Buka Surat</Link></div>
    {item.letter_status==='CANCELLED'&&<p className="text-sm text-red-700">Surat dibatalkan dan sudah tidak berlaku. Riwayat pengiriman tetap tersedia.</p>}
    <dl className="grid sm:grid-cols-2 gap-2 text-sm"><div><dt className="text-neutral-500">Status surat</dt><dd>{item.letter_status==='CANCELLED'?'Dibatalkan':'Final'}</dd></div><div><dt className="text-neutral-500">Pengiriman resmi</dt><dd>{mailboxDate(item.sent_at)}</dd></div></dl>
    {folder==='OUTBOX'&&<p className="text-xs text-neutral-600">{summary.total} penerima · {summary.read} membuka · penerimaan utama {summary.received}/{summary.primary} · {summary.cc} tembusan</p>}
    <div className="grid gap-3 md:grid-cols-2">{item.recipients.map(r=><div key={r.profile_id} className="border rounded-xl p-3 text-sm space-y-1"><p className="font-semibold break-words">{r.name}: {r.role==='PRIMARY'?'Penerima utama':'Tembusan (CC)'}</p><p>Dibaca: {mailboxDate(r.read_at)||'Belum dibaca'}</p><p>Diterima: {r.role==='CC'?'Salinan; tanpa konfirmasi penerimaan utama':mailboxDate(r.received_at)||'Belum dikonfirmasi'}</p>{r.role==='PRIMARY'&&<p>Balasan: {r.commented_at?'Sudah ditanggapi melalui komentar: '+mailboxDate(r.commented_at):r.replied_at?'Sudah Dibalas: '+mailboxDate(r.replied_at):'Dapat ditanggapi melalui komentar atau surat; sesuai kebutuhan.'}</p>}{r.role==='CC'&&<p className="text-xs text-neutral-600">Tidak otomatis wajib membalas.</p>}{folder==='INBOX'&&item.letter_status!=='CANCELLED'&&r.role==='PRIMARY'&&!r.received_at&&<Button variant="secondary" isLoading={busy===item.dispatch_id} disabled={busy!==null} onClick={()=>receive(item.dispatch_id)}>Konfirmasi Terima Surat</Button>}</div>)}</div>
   </Card>;
  })}</div>}

 </div>;
}
