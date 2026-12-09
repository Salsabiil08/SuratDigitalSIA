import JSZip from 'jszip';
import { PDFDocument, clip, endPath, popGraphicsState, pushGraphicsState, rectangle, rgb } from 'pdf-lib';
import { createHash } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { inspectDocument } from '@/lib/letter-document';

const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const SIG_LOGO_URL='https://sig.id/storage/downloads/logo-sig/sig-latar-putih.png';
const SIG_MEDIA_PATH='word/media/siadocs-sig-official.png';
const SIG_REL_TARGET='media/siadocs-sig-official.png';
const SIG_CROP_XML='<a:srcRect l="29000" t="21500" r="31000" b="48000"/>'; 
let officialSigLogoPromise:Promise<Uint8Array>|null=null;

async function getOfficialSigLogo(override?:Uint8Array) {
  if(override)return new Uint8Array(override);
  if(!officialSigLogoPromise) {
    officialSigLogoPromise=(async()=>{
      const response=await fetch(SIG_LOGO_URL,{cache:'force-cache',headers:{Accept:'image/png'}});
      if(!response.ok)throw new Error('Logo resmi SIG tidak dapat diambil dari sumber resmi.');
      const logo=new Uint8Array(await response.arrayBuffer());
      if(logo[0]!==0x89||logo[1]!==0x50||logo[2]!==0x4e||logo[3]!==0x47)throw new Error('Aset logo SIG resmi bukan berkas PNG yang valid.');
      return logo;
    })();
  }
  try {
    return new Uint8Array(await officialSigLogoPromise);
  } catch(error) {
    officialSigLogoPromise=null;
    throw error;
  }
}

/**
 * Replace only the SIG image in a DOCX header. The image extent, position,
 * SIA logo, text, tables and all other letterhead content remain untouched.
 * The original stored object is never overwritten; this changes the served copy.
 */
export async function normalizeLetterheadLogos(bytes:Uint8Array,logoOverride?:Uint8Array) {
  const zip=await JSZip.loadAsync(bytes);
  let changed=false;
  let officialLogo:Uint8Array|undefined;
  const headers=Object.keys(zip.files).filter(path=>/^word\/header\d+\.xml$/.test(path));
  for(const path of headers) {
    const file=zip.file(path);
    if(!file)continue;
    let xml=await file.async('string');
    const drawings=xml.match(/<wp:(?:inline|anchor)\b[\s\S]*?<\/wp:(?:inline|anchor)>/g)||[];
    const logoDrawings=drawings.filter(drawing=>/<a:blip\b/.test(drawing)&&/<wp:extent\b/.test(drawing));
    if(logoDrawings.length<2)continue;
    const sigLogo=logoDrawings.find(drawing=>/(?:name|descr)=["'][^"']*\bSIG\b[^"']*["']/i.test(drawing))||logoDrawings[0];
    if(!sigLogo)continue;
    const relationshipId=sigLogo.match(/<a:blip\b[^>]*\br:embed=["']([^"']+)["']/)?.[1];
    if(!relationshipId)continue;
    const directory=path.slice(0,path.lastIndexOf('/')+1);
    const filename=path.slice(path.lastIndexOf('/')+1);
    const relationshipsPath=directory+'_rels/'+filename+'.rels';
    const relationshipsFile=zip.file(relationshipsPath);
    if(!relationshipsFile)continue;
    let relationships=await relationshipsFile.async('string');
    const relation=(relationships.match(/<Relationship\b[^>]*\/>/g)||[]).find(tag=>{
      const id=tag.match(/\bId=["']([^"']+)["']/)?.[1];
      const type=tag.match(/\bType=["']([^"']+)["']/)?.[1]||'';
      return id===relationshipId&&/\/image$/i.test(type);
    });
    if(!relation)continue;
    const nextRelation=relation.replace(/\bTarget=["'][^"']+["']/,'Target="'+SIG_REL_TARGET+'"');
    if(nextRelation===relation&&!zip.file(SIG_MEDIA_PATH))continue;
    const fill=sigLogo.match(/<pic:blipFill\b[\s\S]*?<\/pic:blipFill>/)?.[0];
    if(!fill)continue;
    let nextFill=/<a:srcRect\b[^>]*\/>/.test(fill)
      ?fill.replace(/<a:srcRect\b[^>]*\/>/,SIG_CROP_XML)
      :fill.replace(/<a:blip\b[^>]*(?:\/>|>[\s\S]*?<\/a:blip>)/,'$&'+SIG_CROP_XML);
    if(nextFill===fill&&nextRelation===relation)continue;
    if(!officialLogo)officialLogo=await getOfficialSigLogo(logoOverride);
    const nextDrawing=sigLogo.replace(fill,nextFill);
    xml=xml.replace(sigLogo,nextDrawing);
    relationships=relationships.replace(relation,nextRelation);
    zip.file(path,xml);
    zip.file(relationshipsPath,relationships);
    changed=true;
  }
  if(!changed)return bytes;
  if(!officialLogo)officialLogo=await getOfficialSigLogo(logoOverride);
  zip.file(SIG_MEDIA_PATH,officialLogo);
  const contentTypesFile=zip.file('[Content_Types].xml');
  if(contentTypesFile) {
    let contentTypes=await contentTypesFile.async('string');
    if(!/<Default\b[^>]*\bExtension=["']png["']/i.test(contentTypes)) {
      contentTypes=contentTypes.replace('</Types>','<Default Extension="png" ContentType="image/png"/></Types>');
      zip.file('[Content_Types].xml',contentTypes);
    }
  }
  return new Uint8Array(await zip.generateAsync({type:'uint8array',compression:'DEFLATE'}));
}

/**
 * Normalize the SIG mark on a served PDF copy of generated external/billing
 * letters. The stored signed/final PDF remains immutable. The white patch is
 * restricted to the existing SIG logo position in the standard A4/Letter header.
 */
export async function normalizeLetterheadPdfLogo(bytes:Uint8Array,category:string|undefined|null,logoOverride?:Uint8Array) {
  if(category!=='EXTERNAL'&&category!=='BILLING')return bytes;
  const logoBytes=await getOfficialSigLogo(logoOverride);
  const pdf=await PDFDocument.load(bytes,{updateMetadata:false});
  const logo=await pdf.embedPng(logoBytes);
  let changed=false;
  for(const page of pdf.getPages()) {
    const {width,height}=page.getSize();
    if(width<500||width>650||height<700||height>900)continue;
    const x=width*0.12;
    const logoWidth=width*0.08;
    const logoHeight=logoWidth/(0.40*1024/(0.305*768));
    const top=height*0.027;
    const y=height-top-logoHeight;
    page.drawRectangle({
      x:x-1,y:y-1,width:logoWidth+2,height:logoHeight+2,
      color:rgb(1,1,1),borderColor:rgb(1,1,1),borderWidth:0,
    });
    const fullWidth=logoWidth/0.40;
    const fullHeight=logoHeight/0.305;
    page.pushOperators(
      pushGraphicsState(),
      rectangle(x,y,logoWidth,logoHeight),
      clip(),
      endPath(),
    );
    page.drawImage(logo,{
      x:x-0.29*fullWidth,
      y:y-0.48*fullHeight,
      width:fullWidth,
      height:fullHeight,
    });
    page.pushOperators(popGraphicsState());
    changed=true;
  }
  return changed?new Uint8Array(await pdf.save()):bytes;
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

/** SIG logo replacement is intentionally limited to external and billing standard letterheads. */
export function shouldNormalizeSigLetterhead(category:string|undefined|null,variant:LetterheadVariant='STANDARD') {
  return variant==='STANDARD' && (category==='EXTERNAL' || category==='BILLING');
}

export async function getLetterhead(code:string, variant:LetterheadVariant='STANDARD') {
  const db=createAdminClient();
  const {data,error}=await db.from('letter_templates')
    .select('template_path,template_hash,letter_types!inner(code,category)')
    .eq('letter_types.code',code).eq('template_variant',variant).eq('is_active',true).not('template_path','is',null).maybeSingle();
  if(error)throw new Error('Master kop belum dapat dimuat.');
  if(!data)return undefined;
  const type=data.letter_types as unknown as {code:string;category:string};
  return downloadLetterhead(data.template_path,data.template_hash,shouldNormalizeSigLetterhead(type.category,variant));
}

export async function downloadLetterhead(path:string,hash:string,replaceSigLogo=false) {
  const db=createAdminClient();
  const object=await db.storage.from('letter-documents').download(path);
  if(object.error||!object.data)throw new Error('Berkas master kop tidak tersedia.');
  const bytes=new Uint8Array(await object.data.arrayBuffer());
  if(digest(bytes)!==hash)throw new Error('Berkas master kop tidak sesuai catatan.');
  return replaceSigLogo?normalizeLetterheadLogos(bytes):bytes;
}

/** Validasi varian disposisi tetap memakai validasi kop DOCX standar.
 * Isi surat dan kotak disposisi dibentuk oleh generator SIADocs, bukan disalin dari body unggahan.
 */
export async function validateDispositionLetterhead(bytes:Uint8Array) {
  await validateLetterhead(bytes);
}
