import JSZip from 'jszip';
import { createHash } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { inspectDocument } from '@/lib/letter-document';

const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const EMU_PER_INCH=914400;

/**
 * Normalize the two image logos in external/billing letterhead headers.
 * Work on a downloaded copy only: the original Storage object and its hash remain untouched.
 * Single-logo headers (including the internal letterhead) are deliberately left unchanged.
 */
export async function normalizeLetterheadLogos(bytes:Uint8Array) {
  const zip=await JSZip.loadAsync(bytes);
  let changed=false;
  const headers=Object.keys(zip.files).filter(path=>/^word\/header\d+\.xml$/.test(path));
  for(const path of headers) {
    const file=zip.file(path);
    if(!file)continue;
    let xml=await file.async('string');
    const drawings=xml.match(/<wp:(?:inline|anchor)\b[\s\S]*?<\/wp:(?:inline|anchor)>/g)||[];
    const logoDrawings=drawings.filter(drawing=>/<a:blip\b/.test(drawing)&&/<wp:extent\b/.test(drawing));
    if(logoDrawings.length!==2)continue;

    xml=xml.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g,paragraph=>{
      if(!/<wp:(?:inline|anchor)\b/.test(paragraph))return paragraph;
      if(/<w:pPr\b[^>]*>/.test(paragraph)) {
        return paragraph.replace(/<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>/,pPr=>{
          if(/<w:jc\b/.test(pPr))return pPr.replace(/<w:jc\b[^>]*\/>/,'<w:jc w:val="center"/>');
          return pPr.replace('</w:pPr>','<w:jc w:val="center"/></w:pPr>');
        });
      }
      return paragraph.replace(/(<w:p\b[^>]*>)/,'$1<w:pPr><w:jc w:val="center"/></w:pPr>');
    });

    xml=xml.replace(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g,cell=>{
      if(!/<wp:(?:inline|anchor)\b/.test(cell))return cell;
      if(/<w:tcPr\b[^>]*>/.test(cell)) {
        return cell.replace(/<w:tcPr\b[^>]*>/,'$&<w:vAlign w:val="center"/>');
      }
      return cell.replace(/(<w:tc\b[^>]*>)/,'$1<w:tcPr><w:vAlign w:val="center"/></w:tcPr>');
    });

    xml=xml.replace(/<wp:(inline|anchor)\b[\s\S]*?<\/wp:\1>/g,drawing=>{
      if(!/<a:blip\b/.test(drawing))return drawing;
      const extent=drawing.match(/<wp:extent\b([^>]*)\/>/);
      if(!extent)return drawing;
      const attributes=extent[1]??"";
      const cx=Number(attributes.match(/\bcx="(\d+)"/)?.[1]);
      const cy=Number(attributes.match(/\bcy="(\d+)"/)?.[1]);
      if(!cx||!cy)return drawing;
      const targetHeight=Math.round(0.42*EMU_PER_INCH);
      const maxWidth=Math.round(1.9*EMU_PER_INCH);
      const ratio=cx/cy;
      let height=targetHeight;
      let width=Math.round(height*ratio);
      if(width>maxWidth){width=maxWidth;height=Math.round(width/ratio);}
      const update=(tag:string)=>tag
        .replace(/\bcx="\d+"/, `cx="${width}"`)
        .replace(/\bcy="\d+"/, `cy="${height}"`);
      let next=drawing.replace(extent[0],update(extent[0]));
      next=next.replace(/<a:ext\b[^>]*\/>/,tag=>update(tag));
      return next;
    });
    zip.file(path,xml);
    changed=true;
  }
  return changed?new Uint8Array(await zip.generateAsync({type:'uint8array'})):bytes;
}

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
    const settings=(await settingsFile.async('string')).replace(/<w:attachedTemplate\b[^>]*\/>/g,'');
    const rels=(await relsFile.async('string')).replace(
      /<Relationship\b(?=[^>]*\bType=["'][^"']*\/attachedTemplate["'])(?=[^>]*\bTargetMode=["']External["'])[^>]*\/>/g,
      '',
    );
    zip.file('word/settings.xml',settings);
    zip.file('word/_rels/settings.xml.rels',rels);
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
  return normalizeLetterheadLogos(bytes);
}

/** Validasi varian disposisi tetap memakai validasi kop DOCX standar.
 * Isi surat dan kotak disposisi dibentuk oleh generator SIADocs, bukan disalin dari body unggahan.
 */
export async function validateDispositionLetterhead(bytes:Uint8Array) {
  await validateLetterhead(bytes);
}
