'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {cancelTakenNumber} from '@/server/actions/manual-numbers';
import {Field,Textarea} from '@/components/ui/field';
import {Button} from '@/components/ui/button';
import {Card} from '@/components/ui/card';
import {PageHeader} from '@/components/ui/page-header';
import {ActionNotice} from '@/components/ui/action-notice';

export function TakenNumber({id,number,cancelled,canCancel}:{id:string;number:string;cancelled:boolean;canCancel:boolean}){
 const router=useRouter();
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const active=useRef(false);
 const [error,setError]=useState(false);
 return <div className="space-y-4">
  <PageHeader title="Nomor Surat"/>
  <Card className="space-y-3 p-5">
   <p className="break-all font-mono text-lg font-semibold">{number}</p>
   {cancelled?<p className="font-semibold text-red-700">Nomor Batal</p>:<Button type="button" variant="secondary" onClick={async()=>{
    try {await navigator.clipboard.writeText(number);setError(false);setMessage('Nomor surat disalin.');}
    catch {setError(true);setMessage('Nomor belum tersalin. Pilih teks nomor untuk menyalinnya.');}
   }}>Salin</Button>}
   {canCancel&&!cancelled&&<details className="text-sm">
    <summary className="cursor-pointer font-semibold">Pembatalan Nomor</summary>
    <form className="mt-3 space-y-2" onSubmit={async event=>{
      event.preventDefault();
      if(active.current)return;
      active.current=true;
      setBusy(true);setMessage('');
      try{
       const reason=String(new FormData(event.currentTarget).get('reason')||'');
       const result=await cancelTakenNumber(id,reason);
       if(result.error)throw new Error(result.error);
       setError(false);setMessage('Nomor surat dibatalkan.');router.refresh();
      }catch(e){setError(true);setMessage(e instanceof Error?e.message:'Nomor belum dapat dibatalkan.');}
      finally{active.current=false;setBusy(false);}
    }}>
     <Field label="Alasan pembatalan" htmlFor="take-cancel-reason" required><Textarea id="take-cancel-reason" name="reason" required maxLength={1000}/></Field>
     <Button type="submit" variant="danger" isLoading={busy}>Batalkan Nomor</Button>
    </form>
   </details>}
   {message&&<ActionNotice kind={error?'error':'success'}>{message}</ActionNotice>}
  </Card>
 </div>;
}
