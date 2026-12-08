import JSZip from 'jszip';
import { createHash } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { inspectDocument } from '@/lib/letter-document';

const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const EMU_PER_INCH=914400;
const SIG_LOGO_WIDTH=Math.round(1.35*EMU_PER_INCH);
const SIG_LOGO_MAX_HEIGHT=Math.round(0.78*EMU_PER_INCH);

/**
 * Normalize the left-hand SIG mark in external/billing letterhead headers.
 * The uploaded templates may contain additional header drawings (for example
 * decorative marks or image fallbacks), so the old "exactly two images" guard
 * silently skipped the real production templates. The first image drawing in
 * these approved two-logo templates is the SIG mark; later drawings (including
 * the SIA logo) are deliberately left byte-for-byte unchanged.
 *
 * This is presentation-only: stored source bytes and their audit hashes remain
 * untouched. downloadLetterhead() and downloadVersion() both use this function,
 * so Master Kop and existing DOCX letters receive the same corrected copy.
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
    // The SIG mark is the first left-to-right image in the external/billing header.
    const sigLogo=logoDrawings[0];
    if(!sigLogo)continue;
    const extent=sigLogo.match(/<wp:extent\\b([^>]*)\\/>/);
    if(!extent)continue;
    const cx=Number(extent[1]?.match(/\\bcx=["'](\\d+)["']/)?.[1]);
    const cy=Number(extent[1]?.match(/\\bcy=["'](\\d+)["']/)?.[1]);
    if(!cx||!cy)continue;
    // Match the official SIG mark's wide horizontal lockup while preserving
    // the exact source aspect ratio and preventing a tall logo from overflowing.
    const ratio=cx/cy;
    let width=SIG_LOGO_WIDTH;
    let height=Math.round(width/ratio);
    if(height>SIG_LOGO_MAX_HEIGHT) {
      height=SIG_LOGO_MAX_HEIGHT;
      width=Math.round(height*ratio);
    }
    const resize=(tag:string)=>tag
      .replace(/\\bcx=["']\\d+["']/, 'cx="'+width+'"')
      .replace(/\\bcy=["']\\d+["']/, 'cy="'+height+'"');
    const normalized=sigLogo
      .replace(extent[0],resize(extent[0]))
      // Keep DrawingML's picture transform in sync with the outer extent.
      .replace(/<a:ext\\b(?=[^>]*\\bcx=["']\\d+["'])(?=[^>]*\\bcy=["']\\d+["'])[^>]*\\/>/g,resize);
    if(normalized===sigLogo)continue;
    xml=xml.replace(sigLogo,normalized);
    zip.file(path,xml);
    changed=true;
  }
  return changed?new Uint8Array(await zip.generateAsync({type:'uint8array',compression:'DEFLATE'})):bytes;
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
