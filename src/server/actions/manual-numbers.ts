'use server';
import {requireUser} from '@/server/auth';
import {createAdminClient} from '@/lib/supabase/admin';
import {revalidatePath} from 'next/cache';
// Compatibility for old clients. New numbers must use the authorization-checked entry point.
export async function reserveManualNumber(_input:{type:string;subject:string;signer?:string;key:string}) {
 return {success:false,id:undefined,number:undefined,error:'Buka ulang halaman Ambil Nomor untuk mengambil nomor resmi.'};
}
export async function takeOfficialNumber(input:{type:string;subject:string;sender:string;recipient?:string;recipientText?:string;category:string;date:string;key:string}) {
 try {
  const user=await requireUser();
  const uuid=(v:string)=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
  if(!['IN','KRE','Tag'].includes(input.type)||!uuid(input.key)||!uuid(input.sender)||(input.recipient&&!uuid(input.recipient))
    ||!input.subject?.trim()||input.subject.trim().length>500||!/^\d{4}-\d{2}-\d{2}$/.test(input.date)
    ||!['PERMOHONAN','PEMBERITAHUAN','LAPORAN'].includes(input.category))throw new Error('Lengkapi data surat.');
  const {data,error}=await createAdminClient().rpc('take_official_number',{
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
