import JSZip from 'jszip';
import { createHash } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { inspectDocument } from '@/lib/letter-document';

const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');

export async function validateLetterhead(bytes:Uint8Array) {
  await inspectDocument(bytes,'DOCX',0,[],false,false);
  const zip=await JSZip.loadAsync(bytes);
  const body=await zip.file('word/document.xml')?.async('string');
  if(!body?.includes('<w:headerReference'))throw new Error('DOCX kop harus menyimpan kop di bagian header Word.');
  const relations=await Promise.all(zip.file(/\.rels$/).map(file=>file.async('string')));
  if(relations.some(xml=>/TargetMode\s*=\s*["']External["']/i.test(xml)))throw new Error('Gunakan kop dengan gambar lokal di dalam DOCX.');
}

export type LetterheadVariant = 'STANDARD' | 'WITH_DISPOSITION';

export async function getLetterhead(code:string, variant:LetterheadVariant='STANDARD') {
  const db=createAdminClient();
  const {data,error}=await db.from('letter_templates')
    .select('template_path,template_hash,letter_types!inner(code)')
    .eq('letter_types.code',code).eq('template_variant',variant).eq('is_active',true).not('template_path','is',null).maybeSingle();
  if(error)throw new Error('Master kop belum dapat dimuat.');
  if(!data)return undefined;
  return downloadLetterhead(data.template_path,data.template_hash);
}

export async function downloadLetterhead(path:string,hash:string) {
  const db=createAdminClient();
  const object=await db.storage.from('letter-documents').download(path);
  if(object.error||!object.data)throw new Error('Berkas master kop tidak tersedia.');
  const bytes=new Uint8Array(await object.data.arrayBuffer());
  if(digest(bytes)!==hash)throw new Error('Berkas master kop tidak sesuai catatan.');
  return bytes;
}

/** Template disposisi harus menyediakan label dan tabel berkotak di dokumen utama. */
export async function validateDispositionLetterhead(bytes:Uint8Array) {
  await validateLetterhead(bytes);
  const zip=await JSZip.loadAsync(bytes);
  const body=await zip.file('word/document.xml')?.async('string')||'';
  if(!/Disposisi\\s+[\\s\\S]{1,100}?<\\/w:t>/i.test(body) || !/<w:tblBorders>[\\s\\S]*?<\\/w:tblBorders>/.test(body) || !/<w:tbl>[\\s\\S]*?<\\/w:tbl>/.test(body))
    throw new Error('Kop khusus disposisi wajib memuat judul Disposisi dan tabel kotak disposisi ber-border pada halaman surat.');
}
