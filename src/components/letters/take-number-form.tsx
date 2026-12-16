'use client';

import {useEffect,useRef,useState} from 'react';
import {ArrowLeft} from 'lucide-react';
import {useRouter} from 'next/navigation';
import {takeOfficialNumber} from '@/server/actions/manual-numbers';
import type {getWorkflowOptions} from '@/server/actions/workflow';
import {internalSenderOptions,organizationMember} from '@/domain/official-sender';
import {correspondenceGroups,personOptionLabel} from '@/domain/person-identity';
import {jakartaDate} from '@/domain/workflow';
import {PageHeader} from '@/components/ui/page-header';
import {Card} from '@/components/ui/card';
import {Field,Input,Select} from '@/components/ui/field';
import {Button} from '@/components/ui/button';
import {ActionNotice} from '@/components/ui/action-notice';

export function TakeNumberForm({options}:{options:Awaited<ReturnType<typeof getWorkflowOptions>>}) {
 const router=useRouter();
 const [type,setType]=useState('IN');
 const [recipient,setRecipient]=useState('');
 const [selectedSender,setSelectedSender]=useState('');
 const [error,setError]=useState('');
 const [pending,setPending]=useState(false);
 const request=useRef<{serialized:string;key:string}>();
 const active=useRef(false);
 const [dirty,setDirty]=useState(false);
 useEffect(()=>{
  if(!dirty)return;
  const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
  window.addEventListener('beforeunload',warn);
  return ()=>window.removeEventListener('beforeunload',warn);
 },[dirty]);
 function cancel(){
  if(active.current || (dirty && !window.confirm('Batalkan pengisian? Perubahan yang belum disimpan akan hilang.')))return;
  setDirty(false);
  router.push('/surat');
 }
 const members=options.people.flatMap(p=>{const member=organizationMember(p.id,p.position,p.unitId,p.assignmentId,p.supervisorAssignmentId);return member?[member]:[];});
 const actor=members.find(m=>m.id===options.user.id);
 const to=members.find(m=>m.id===recipient);
 const eligible=type==='IN'?(actor&&to?internalSenderOptions(actor,to,members,options.organizationUnits||[]):[]):[];
 const senders=type==='IN'?options.people.filter(p=>eligible.some(m=>m.id===p.id)):options.people.filter(p=>p.signer);
 const billingSenders=options.people.filter(p=>p.signer&&p.position==='SM'&&p.unitId===options.financeUnitId);
 const billingRecipients=options.people.filter(p=>p.signer&&p.position==='DIR');
 const billingSender=billingSenders.length===1?billingSenders[0]:undefined;
 const billingRecipient=billingRecipients.length===1?billingRecipients[0]:undefined;
 const sender=type==='Tag'?(billingSender?.id||''):senders.length===1?senders[0]!.id:senders.some(p=>p.id===selectedSender)?selectedSender:'';
 const canBill=!!options.financeUnitId&&options.user.unit?.id===options.financeUnitId;
 const today=jakartaDate();

 return <div className="max-w-6xl space-y-4">
  <PageHeader title="Ambil Nomor" actions={
   <Button type="button" variant="secondary" className="md:hidden" aria-label="Kembali ke Surat Saya" disabled={pending} onClick={cancel}>
    <ArrowLeft aria-hidden="true" size={18}/>
   </Button>
  }/>
  {error&&<ActionNotice popupOnly>{error}</ActionNotice>}
  <form className="space-y-4" onChange={()=>setDirty(true)} onSubmit={async event=>{
   event.preventDefault();
   if(active.current)return;
   setError('');
   if(type==='Tag'&&(!billingSender||!billingRecipient)){setError('Konfigurasi Kepada dan Dari tagihan belum lengkap.');return;}
   if(!sender){setError('Pilih pengirim resmi yang berwenang.');return;}
   const data=new FormData(event.currentTarget);
   const source=data.get('source');
   if(!(source instanceof File)||!source.size||source.size>3*1024*1024){
    setError('Unggah surat PDF atau DOCX dengan ukuran maksimal 3 MB.');
    return;
   }
   const archive=new FormData();
   archive.set('source',source);
   const fields={type,sender,recipient:type==='Tag'?billingRecipient?.id:type==='IN'?recipient:undefined,recipientText:type!=='KRE'?undefined:String(data.get('recipientText')||'').trim(),
    subject:String(data.get('subject')||'').trim(),category:String(data.get('category')||''),date:String(data.get('date')||'')};
   const serialized=JSON.stringify(fields);
   if(request.current?.serialized!==serialized)request.current={serialized,key:crypto.randomUUID()};
   active.current=true;
   setPending(true);
   let issued=false;
   try {
    const result=await takeOfficialNumber({...fields,key:request.current.key}, archive);
    if(!result.id)throw new Error(result.error||'Nomor belum dapat diterbitkan.');
    setDirty(false);
    router.replace('/surat/ambil-nomor?nomor='+encodeURIComponent(result.id));
    issued=true;
   } catch (e) {
    setError(e instanceof Error?e.message:'Nomor belum dapat diterbitkan.');
   } finally {
    if(!issued){active.current=false;setPending(false);}
   }
  }}>
   <Card className="p-5">
    <fieldset disabled={pending} className="min-w-0 space-y-4">
     <h2 className="font-bold">Data Surat</h2>
     <Field label="Jenis Surat" htmlFor="take-type" required>
      <Select id="take-type" value={type} onChange={e=>{setType(e.target.value);setRecipient('');setSelectedSender('');}}>
       <option value="IN">Internal</option><option value="KRE">Eksternal</option>{canBill&&<option value="Tag">Surat Pengantar Tagihan</option>}
      </Select>
     </Field>
     <Field label="Kategori Surat" htmlFor="take-category" required>
      <Select id="take-category" name="category" required defaultValue="PEMBERITAHUAN">
       {options.categories.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}
      </Select>
     </Field>
     <Field label="Tanggal Surat" htmlFor="take-date" required><Input id="take-date" name="date" type="date" min={today} defaultValue={today} required/></Field>
     <Field label="Kepada (To)" htmlFor="take-recipient" required>
      {type==='Tag'?<Input id="take-recipient" readOnly value={billingRecipient?personOptionLabel(billingRecipient):'Konfigurasi penerima tagihan belum unik atau belum aktif.'}/>:type==='IN'?<Select id="take-recipient" value={recipient} required onChange={e=>{setRecipient(e.target.value);setSelectedSender('');}}>
       <option value="">Pilih penerima</option>
       {correspondenceGroups(options.people.filter(p=>p.id!==options.user.id&&members.some(m=>m.id===p.id))).map(group=><optgroup key={group.label} label={group.label}>
        {group.people.map(p=><option key={p.id} value={p.id}>{personOptionLabel(p)}</option>)}</optgroup>)}
      </Select>:<Input key={type} id="take-recipient" name="recipientText" maxLength={500} required/>}
     </Field>
     <Field label="Dari (From)" htmlFor="take-sender" required>
      {type==='Tag'?<Input id="take-sender" readOnly value={billingSender?personOptionLabel(billingSender):'Konfigurasi pengirim tagihan belum unik atau belum aktif.'}/>:senders.length===1?<output id="take-sender" className="flex min-h-11 items-center rounded-lg border border-neutral-200 bg-neutral-50 px-4 text-sm">{personOptionLabel(senders[0]!)}</output>:
       <Select id="take-sender" required value={sender} onChange={e=>setSelectedSender(e.target.value)}>
        <option value="">Pilih pengirim resmi</option>{senders.map(p=><option key={p.id} value={p.id}>{personOptionLabel(p)}</option>)}
       </Select>}
     </Field>
     <Field label="Perihal" htmlFor="take-subject" required><Input id="take-subject" name="subject" maxLength={500} required/></Field>
     <Field label="Unggah Surat (PDF/DOCX, maks. 3 MB)" htmlFor="take-source" required>
      <Input id="take-source" name="source" type="file" accept=".pdf,.docx" required onChange={()=>{request.current=undefined;}}/>
     </Field>
    </fieldset>
   </Card>
   <div className="flex flex-wrap gap-2">
    <Button type="submit" isLoading={pending}>Ambil Nomor</Button>
    <Button type="button" variant="secondary" disabled={pending} onClick={cancel}>Batal</Button>
   </div>
  </form>
 </div>;
}
