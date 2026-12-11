'use server';
import {peopleOptions} from '@/server/letter-workflow';
import {requireUser} from '@/server/auth';
import {createAdminClient} from '@/lib/supabase/admin';
import {createHash} from 'node:crypto';
import JSZip from 'jszip';
import {BUCKET_DOCUMENTS} from '@/server/storage';
import {revalidatePath} from 'next/cache';
// Compatibility for old clients. New numbers must use the authorization-checked entry point.
export async function reserveManualNumber(_input:{type:string;subject:string;signer?:string;key:string}) {
 return {success:false,id:undefined,number:undefined,error:'Buka ulang halaman Ambil Nomor untuk mengambil nomor resmi.'};
}
export async function takeOfficialNumber(input:{type:string;subject:string;sender:string;recipient?:string;recipientText?:string;category:string;date:string;key:string}, archive?:FormData) {
 try {
  const user=await requireUser();
  const uuid=(v:string)=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
  if(!['IN','KRE','Tag'].includes(input.type)||!uuid(input.key)||!uuid(input.sender)||(input.recipient&&!uuid(input.recipient))
    ||!input.subject?.trim()||input.subject.trim().length>500||!/^\d{4}-\d{2}-\d{2}$/.test(input.date)
    ||!['PERMOHONAN','PEMBERITAHUAN','LAPORAN'].includes(input.category))throw new Error('Lengkapi data surat.');
  if(input.type==='Tag'){
   const options=await peopleOptions();
   if(!options.financeUnitId||options.user.unit?.id!==options.financeUnitId)throw new Error('Surat penagihan khusus unit Finance.');
   const senders=options.people.filter(p=>p.signer&&p.position==='SM'&&p.unitId===options.financeUnitId);
   const recipients=options.people.filter(p=>p.signer&&p.position==='DIR');
   if(senders.length!==1||recipients.length!==1||input.sender!==senders[0]!.id||input.recipient!==recipients[0]!.id)throw new Error('Konfigurasi Kepada dan Dari tagihan berubah. Muat ulang halaman.');
   input={...input,recipientText:undefined};
  }
  const source=archive instanceof FormData?archive.get('source'):null;
  if(!(source instanceof File)||!source.size||source.size>3*1024*1024)
   throw new Error('Unggah surat PDF atau DOCX dengan ukuran maksimal 3 MB.');
  const bytes=Buffer.from(await source.arrayBuffer());
  const pdf=/\.pdf$/i.test(source.name)&&bytes.subarray(0,5).toString('ascii')==='%PDF-';
  const docx=/\.docx$/i.test(source.name)?await JSZip.loadAsync(bytes).catch(()=>null):null;
  if(!pdf&&!(docx?.file('[Content_Types].xml')&&docx.file('word/document.xml')))
   throw new Error('Berkas surat harus berupa PDF atau DOCX yang valid.');

  const admin=createAdminClient();
  const hash=createHash('sha256').update(bytes).digest('hex');
  const bucket=admin.storage.from(BUCKET_DOCUMENTS);
  const path=`manual-number/${user.id}/${input.key.toLowerCase()}/source`;
  const upload=await bucket.upload(path,bytes,{
   contentType:pdf?'application/pdf':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
   upsert:false,
  });
  if(upload.error){
   const previous=await bucket.download(path);
   if(!previous.data||createHash('sha256').update(Buffer.from(await previous.data.arrayBuffer())).digest('hex')!==hash)
    throw new Error('Arsip surat belum tersimpan. Coba unggah kembali.');
  }

  const {data,error}=await admin.rpc('take_official_number',{
    p_actor:user.id,p_type:input.type,p_subject:input.subject.trim(),p_sender:input.sender,
    p_recipient:input.recipient||null,p_recipient_text:input.recipientText||null,p_category:input.category,p_date:input.date,p_key:input.key,
  });
  if(error)throw new Error(error.message);
  for(const path of ['/','/surat','/register-nomor','/surat/ambil-nomor'])revalidatePath(path);
  return {id:data.id as string};
 }catch(error){return {error:error instanceof Error?error.message:'Nomor belum dapat diterbitkan.'};}
}

export async function canCancelTakenNumber(id:string) {
 const actor=await requireUser();
 const {data,error}=await createAdminClient().rpc('can_cancel_taken_number',{p_actor:actor.id,p_id:id});
 return !error&&data===true;
}

export async function cancelTakenNumber(id:string,reason:string) {
 try {
  const actor=await requireUser();
  const {error}=await createAdminClient().rpc('cancel_taken_number',{p_actor:actor.id,p_id:id,p_reason:reason});
  if(error)throw new Error(error.message);
  for(const path of ['/','/surat','/register-nomor','/surat/ambil-nomor']) revalidatePath(path);
  return {success:true};
 }catch(error){return {error:error instanceof Error?error.message:'Nomor belum dapat dibatalkan.'};}
}
