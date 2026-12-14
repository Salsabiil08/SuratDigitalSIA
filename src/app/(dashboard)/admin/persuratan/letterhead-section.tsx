import { revalidatePath } from 'next/cache';
import { requireSuperAdmin } from '@/server/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { storeBytes } from '@/server/letter-workflow';
import { sanitizeLetterhead, validateMasterTemplate } from '@/server/letterhead';
import { MasterLetterManagement, type LetterheadVersion } from '../master-surat/management-client';

async function publish(form:FormData) {
  'use server';
  const actor=await requireSuperAdmin();
  const file=form.get('kop');
  const jenis=String(form.get('jenis'));
  const variant=String(form.get('variant')||'STANDARD');
  if(!['IN','KRE','Tag'].includes(jenis)||!['STANDARD','WITH_DISPOSITION'].includes(variant)||(variant==='WITH_DISPOSITION'&&jenis!=='IN')||form.get('confirm')!=='on')return {error:'Konfirmasi aktivasi kop untuk jenis surat ini.'};
  if(!(file instanceof File)||!file.size||file.size>3*1024*1024||!/^([^/\\\p{Cc}]{1,250})\.docx$/iu.test(file.name))
    return {error:'Pilih berkas DOCX kop maksimal 3 MB dengan nama yang valid.'};
  try {
    const bytes=await sanitizeLetterhead(new Uint8Array(await file.arrayBuffer()));
    await validateMasterTemplate(bytes,jenis,variant as 'STANDARD'|'WITH_DISPOSITION');
    const document=await storeBytes(actor.id,bytes,'DOCX');
    const db=createAdminClient();
    const {error}=variant==='WITH_DISPOSITION'
      ? await db.rpc('publish_letterhead_variant_named',{p_actor:actor.id,p_type:jenis,p_variant:variant,p_path:document.path,p_hash:document.hash,p_filename:file.name})
      : await db.rpc('publish_letterhead_named',{p_actor:actor.id,p_type:jenis,p_path:document.path,p_hash:document.hash,p_filename:file.name});
    if(error){await db.storage.from('letter-documents').remove([document.path]);return {error:'Kop belum dapat diaktifkan. Coba lagi.'};}
  } catch(error) {
    return {error:error instanceof Error && /DOCX|gambar lokal|dokumen|placeholder|master kop|pengesahan internal/i.test(error.message)
      ? error.message : 'Berkas DOCX belum dapat diproses.'};
  }
  revalidatePath('/admin/persuratan');
  return {};
}

export async function LetterheadSection() {
  const db=createAdminClient();
  const [templates,audit]=await Promise.all([
    db.from('letter_templates').select('id,version,is_active,original_file_name,template_variant,letter_types!inner(code)').not('template_path','is',null).order('version',{ascending:false}),
    db.from('audit_logs').select('entity_id,occurred_at,profiles!audit_logs_actor_id_fkey(full_name)')
      .eq('action','LETTERHEAD_PUBLISHED').eq('entity_type','letter_templates').order('occurred_at',{ascending:false}),
  ]);
  if(templates.error||audit.error)return <p>Kop dan template surat belum dapat dimuat.</p>;
  const versions:LetterheadVersion[]=templates.data.map(row=>{
    const event=audit.data.find(item=>item.entity_id===row.id);
    return {id:row.id,version:row.version,is_active:row.is_active,fileName:row.original_file_name,
      type:(row.letter_types as unknown as {code:string}).code,variant:row.template_variant||'STANDARD',
      uploadedAt:event?.occurred_at||null,
      uploadedBy:(event?.profiles as unknown as {full_name:string}|null)?.full_name||null};
  });
  return <>
    <details className="rounded-xl border bg-white p-4 text-sm">
      <summary className="cursor-pointer font-semibold">Panduan placeholder DOCX</summary>
      <p className="mt-2">Pertahankan tata letak di Word. Letakkan <code>{'{{body}}'}</code> pada paragraf tersendiri. Gunakan satu baris contoh untuk rincian tagihan.</p>
      <p className="mt-2"><strong>Umum</strong> <code>{'{{letter_number}}, {{city}}, {{letter_date}}, {{recipient_name}}, {{JABATAN_PENERIMA}}, {{recipient_company}}, {{recipient_address}}, {{sender_name}}, {{sender_position}}, {{attachment_count}}, {{subject}}, {{body}}'}</code></p>
      <p className="mt-2"><strong>Tagihan</strong> <code>{'{{#billing_items}}, {{item.no}}, {{item.document_no}}, {{item.description}}, {{item.recipient}}, {{item.bank}}, {{item.account_number}}, {{item.amount}}, {{/billing_items}}, {{total_amount}}, {{amount_in_words}}'}</code></p>
      <p className="mt-2"><strong>Pengesahan dan disposisi</strong> <code>{'{{signer_name}}, {{signer_position}}, {{signature_1}}, {{signature_2}}, {{stamp}}, {{stamp_1}}, {{stamp_2}}, {{JABATAN_PENERIMA_DISPOSISI}}'}</code></p>
    </details>
    <MasterLetterManagement versions={versions} publish={publish}/>
  </>;
}
