import { revalidatePath } from 'next/cache';
import { requireSuperAdmin } from '@/server/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { storeBytes } from '@/server/letter-workflow';
import { sanitizeLetterhead, validateLetterhead, validateDispositionLetterhead } from '@/server/letterhead';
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
    if(variant==='WITH_DISPOSITION')await validateDispositionLetterhead(bytes);else await validateLetterhead(bytes);
    const document=await storeBytes(actor.id,bytes,'DOCX');
    const db=createAdminClient();
    const {error}=variant==='WITH_DISPOSITION'
      ? await db.rpc('publish_letterhead_variant_named',{p_actor:actor.id,p_type:jenis,p_variant:variant,p_path:document.path,p_hash:document.hash,p_filename:file.name})
      : await db.rpc('publish_letterhead_named',{p_actor:actor.id,p_type:jenis,p_path:document.path,p_hash:document.hash,p_filename:file.name});
    if(error)return {error:'Kop belum dapat diaktifkan. Coba lagi.'};
  } catch(error) {
    return {error:error instanceof Error && /DOCX kop|gambar lokal|dokumen|DOCX/i.test(error.message)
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
  return <MasterLetterManagement versions={versions} publish={publish}/>;
}
