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

/** Remove a machine-specific attached Word template link without changing the visible letterhead. */
export async function sanitizeLetterhead(bytes:Uint8Array) {
  const zip=await JSZip.loadAsync(bytes);
  const settingsFile=zip.file('word/settings.xml');
  const relsFile=zip.file('word/_rels/settings.xml.rels');
  if(settingsFile&&relsFile) {
    const settings=(await settingsFile.async('string')).replace(/<w:attachedTemplate\\b[^>]*\\/>/g,'');
    const rels=(await relsFile.async('string')).replace(
      /<Relationship\\b(?=[^>]*\\bType=[\"'][^\"']*\\/attachedTemplate[\"'])(?=[^>]*\\bTargetMode=[\"']External[\"'])[^>]*\\/>/g,
      '',
    );
    zip.file('word/settings.xml',settings);
    zip.file('word/_rels/settings.xml.rels',rels);
  }
  return new Uint8Array(await zip.generateAsync({type:'uint8array'}));
}

export type LetterheadVariant = 'STANDARD' | 'WITH_DISPOSITION';');
      const relation=new RegExp('<Relationship\\\\b(?=[^>]*\\\\bId=[\"\\']'+id+'[\"\\'])(?=[^>]*\\\\bType=[\"\\'][^\"\\']*\\\\/attachedTemplate[\"\\'])[^>]*/>');
      rels=rels.replace(relation,'');
      settings=settings.replace(attached[0],'');
      zip.file('word/settings.xml',settings);
      zip.file('word/_rels/settings.xml.rels',rels);
    }
  }
  return new Uint8Array(await zip.generateAsync({type:'uint8array'}));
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

/** Validasi varian disposisi tetap memakai validasi kop DOCX standar.
 * Isi surat dan kotak disposisi dibentuk oleh generator SIADocs, bukan disalin dari body unggahan.
 */
export async function validateDispositionLetterhead(bytes:Uint8Array) {
  await validateLetterhead(bytes);
}
