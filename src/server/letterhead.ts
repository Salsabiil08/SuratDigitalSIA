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
  const headers=Object.keys(zip.files).filter(path=>/^word\\/header\\d+\\.xml$/.test(path));
  for(const path of headers) {
    const file=zip.file(path);
    if(!file)continue;
    let xml=await file.async('string');
    const drawings=xml.match(/<wp:(?:inline|anchor)\\b[\\s\\S]*?<\\/wp:(?:inline|anchor)>/g)||[];
    const logoDrawings=drawings.filter(drawing=>/<a:blip\\b/.test(drawing)&&/<wp:extent\\b/.test(drawing));
    // In the external and billing templates, SIG is the first (left-hand) logo.
    // Keep the SIA logo and every other part of the header exactly as authored.
    if(logoDrawings.length!==2)continue;
    const sigLogo=logoDrawings[0]!;
    const normalized=sigLogo.replace(/<wp:extent\\b[^>]*\\/>/,tag=>{
      const cx=Number(tag.match(/\\bcx="(\\d+)"/)?.[1]);
      const cy=Number(tag.match(/\\bcy="(\\d+)"/)?.[1]);
      if(!cx||!cy)return tag;
      const maxHeight=Math.round(0.32*EMU_PER_INCH);
      const maxWidth=Math.round(0.95*EMU_PER_INCH);
      const ratio=cx/cy;
      let height=maxHeight;
      let width=Math.round(height*ratio);
      if(width>maxWidth){width=maxWidth;height=Math.round(width/ratio);}
      return tag.replace(/\\bcx="\\d+"/, `cx="${width}"`).replace(/\\bcy="\\d+"/, `cy="${height}"`);
    }).replace(/<a:ext\\b[^>]*\\/>/,tag=>{
      const extent=normalizedExtent(sigLogo);
      return extent?tag.replace(/\\bcx="\\d+"/, `cx="${extent.cx}"`).replace(/\\bcy="\\d+"/, `cy="${extent.cy}"`):tag;
    });
    if(normalized===sigLogo)continue;
    xml=xml.replace(sigLogo,normalized);
    zip.file(path,xml);
    changed=true;
  }
  return changed?new Uint8Array(await zip.generateAsync({type:'uint8array'})):bytes;
}

function normalizedExtent(drawing:string) {
  const tag=drawing.match(/<wp:extent\\b[^>]*\\/>/)?.[0];
  if(!tag)return undefined;
  const cx=Number(tag.match(/\\bcx="(\\d+)"/)?.[1]);
  const cy=Number(tag.match(/\\bcy="(\\d+)"/)?.[1]);
  return cx&&cy?{cx,cy}:undefined;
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
