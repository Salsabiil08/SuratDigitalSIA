import JSZip from 'jszip';
import { Buffer } from 'node:buffer';
import { decodePDFRawStream, PDFArray, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import sharp from 'sharp';
import { posix } from 'node:path';
import { replaceCombinedSigLogo } from './combined-letterhead-logo';
import { SIG_LOGO_BASE64 } from '@/lib/sig-logo-asset';
import { CANONICAL_HEADER_SHA256, CANONICAL_SIG_BOX, CANONICAL_SIG_REL_ID } from '@/lib/letterhead-preview';
import { createHash } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { inspectDocument } from '@/lib/letter-document';

const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const SIG_MEDIA_PATH='word/media/siadocs-sig-official.png';
const SIG_REL_TARGET='media/siadocs-sig-official.png';

async function getOfficialSigLogo(override?:Uint8Array) {
  const logo=override?new Uint8Array(override):new Uint8Array(Buffer.from(SIG_LOGO_BASE64,'base64'));
  if(logo[0]!==0x89||logo[1]!==0x50||logo[2]!==0x4e||logo[3]!==0x47)throw new Error('Aset logo SIG bukan berkas PNG yang valid.');
  return logo;
}

// The bundled Word kop draws the SIG chevron and letters as separate vector groups.
const canonicalSigGroups = new Set(['292735,471170', '545465,307975', '624840,445770']);
const wordImageRelationship = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';

function replaceVectorSig(header: string, relationshipId: string) {
  const alternates = /<mc:AlternateContent\b[\s\S]*?<\/mc:AlternateContent>/g;
  const groups = Array.from(header.matchAll(alternates), match => {
    const block = match[0];
    const offsets = Array.from(block.matchAll(/<wp:posOffset>(-?\d+)<\/wp:posOffset>/g), offset => offset[1]);
    const anchor = block.match(/<wp:anchor\b[\s\S]*?<a:graphic\b/);
    if (!anchor || !block.includes('<wpg:wgp>') || !canonicalSigGroups.has(offsets.join(','))) return;
    return {block, prefix: anchor[0].slice(0, -'<a:graphic'.length), position: offsets.join(',')};
  }).filter(group => group !== undefined);
  if (new Set(groups.map(group => group.position)).size !== canonicalSigGroups.size) return header;

  const {x, y, width, height} = CANONICAL_SIG_BOX;
  const emu = (points: number) => Math.round(points * 12700);
  const extent = `cx="${emu(width)}" cy="${emu(height)}"`;
  const anchor = groups[0]!.prefix
    .replace(/(<wp:positionH[^>]*><wp:posOffset>)-?\d+/, (_, prefix) => prefix + emu(x))
    .replace(/(<wp:positionV[^>]*><wp:posOffset>)-?\d+/, (_, prefix) => prefix + emu(y))
    .replace(/<wp:extent[^>]*\/>/, `<wp:extent ${extent}/>`)
    .replace(/<wp:effectExtent[^>]*\/>/, '<wp:effectExtent l="0" t="0" r="0" b="0"/>')
    .replace(/name="Group [^"]+"/, 'name="SIG" descr="SIG"');
  const picture = `<w:drawing>${anchor}<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
    <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
      <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
        <pic:nvPicPr><pic:cNvPr id="0" name="SIG"/><pic:cNvPicPr/></pic:nvPicPr>
        <pic:blipFill><a:blip r:embed="${relationshipId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
        <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${extent}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
      </pic:pic>
    </a:graphicData>
  </a:graphic></wp:anchor></w:drawing>`;
  return groups.reduce((xml, group, index) => xml.replace(group.block, index === 0 ? picture : ''), header);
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
  let writesStandaloneLogo = false;
  const headers=Object.keys(zip.files).filter(path=>/^word\/header\d+\.xml$/.test(path));
  for(const path of headers) {
    const file=zip.file(path);
    if(!file)continue;
    let xml=await file.async('string');
    const directory=path.slice(0,path.lastIndexOf('/')+1);
    const filename=path.slice(path.lastIndexOf('/')+1);
    const relationshipsPath=directory+'_rels/'+filename+'.rels';
    const relationshipsFile=zip.file(relationshipsPath);
    const canonical = digest(Buffer.from(xml)) === CANONICAL_HEADER_SHA256;
    const vectorRelationshipId = canonical ? CANONICAL_SIG_REL_ID : 'rIdSiadocsVectorSig';
    const vectorHeader = replaceVectorSig(xml, vectorRelationshipId);
    if (vectorHeader !== xml) {
      const relationships = await relationshipsFile?.async('string')
        ?? '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
      if (!relationships.includes('</Relationships>') || relationships.includes(`Id="${vectorRelationshipId}"`)) continue;
      const image = `<Relationship Id="${vectorRelationshipId}" Type="${wordImageRelationship}" Target="${SIG_REL_TARGET}"/>`;
      writesStandaloneLogo = true;
      zip.file(path, vectorHeader);
      zip.file(relationshipsPath, relationships.replace('</Relationships>', image + '</Relationships>'));
      changed = true;
      continue;
    }
    const drawings=xml.match(/<wp:(?:inline|anchor)\b[\s\S]*?<\/wp:(?:inline|anchor)>/g)||[];
    const logoDrawings=drawings.filter(drawing=>/<a:blip\b/.test(drawing)&&/<wp:extent\b/.test(drawing));
    if (relationshipsFile) {
      let relationships = await relationshipsFile.async('string');
      for (const drawing of logoDrawings) {
        const extent = drawing.match(/<wp:extent\b[^>]*>/)?.[0] ?? '';
        const width = Number(extent.match(/\bcx="(\d+)"/)?.[1]);
        const height = Number(extent.match(/\bcy="(\d+)"/)?.[1]);
        if (width < 12700 * 250 || width / height < 4) continue;
        const id = drawing.match(/<a:blip\b[^>]*\br:embed=["']([^"']+)["']/)?.[1];
        const relation = (relationships.match(/<Relationship\b[^>]*\/>/g) ?? [])
          .find(tag => tag.match(/\bId=["']([^"']+)["']/)?.[1] === id &&
            /\bType=["'][^"']+\/image["']/.test(tag));
        const target = relation?.match(/\bTarget=["']([^"']+)["']/)?.[1];
        if (!relation || !target || target.startsWith('media/siadocs-combined-sig-')) continue;
        const sourcePath = target.startsWith('/') ? target.slice(1) : posix.join(directory, target);
        const inputs = target === SIG_REL_TARGET
          ? Object.keys(zip.files).filter(entry => /^word\/media\/(?!siadocs-).+\.(png|jpe?g|webp)$/i.test(entry))
          : [sourcePath];
        officialLogo ??= await getOfficialSigLogo(logoOverride);
        const candidates = [];
        for (const input of inputs) {
          const source = await zip.file(input)?.async('uint8array');
          const replaced = source && await replaceCombinedSigLogo(source, officialLogo).catch(() => undefined);
          if (replaced) candidates.push(replaced);
        }
        if (candidates.length !== 1) continue;
        const nextTarget = `media/siadocs-combined-sig-${digest(candidates[0]!)}.png`;
        zip.file(posix.join(directory, nextTarget), candidates[0]!);
        relationships = relationships.replace(relation, relation.replace(/\bTarget=["'][^"']+["']/, `Target="${nextTarget}"`));
        zip.file(relationshipsPath, relationships);
        changed = true;
      }
    }
    const sigLogo=logoDrawings.find(drawing=>{
      if(!/(?:name|descr)=["'][^"']*\bSIG\b[^"']*["']/i.test(drawing))return false;
      const extent=drawing.match(/<wp:extent\b[^>]*>/)?.[0]||'';
      const w=Number(extent.match(/\bcx="(\d+)"/)?.[1]);
      const h=Number(extent.match(/\bcy="(\d+)"/)?.[1]);
      return w>0&&h>0&&w<=12700*100&&h<=12700*65&&w/h>=1.3&&w/h<=2.2;
    });
    if(!sigLogo)continue;
    const relationshipId=sigLogo.match(/<a:blip\b[^>]*\br:embed=["']([^"']+)["']/)?.[1];
    if(!relationshipId)continue;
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
    const nextFill=fill.replace(/<a:srcRect\b[^>]*\/>/,'');
    if(nextFill===fill&&nextRelation===relation) {
      if(!officialLogo)officialLogo=await getOfficialSigLogo(logoOverride);
      const existing=await zip.file(SIG_MEDIA_PATH)?.async('uint8array');
      if(existing&&Buffer.from(existing).equals(Buffer.from(officialLogo)))continue;
      writesStandaloneLogo = true;
      changed=true;
      continue;
    }
    if(!officialLogo)officialLogo=await getOfficialSigLogo(logoOverride);
    const nextDrawing=sigLogo.replace(fill,nextFill);
    xml=xml.replace(sigLogo,nextDrawing);
    relationships=relationships.replace(relation,nextRelation);
    zip.file(path,xml);
    zip.file(relationshipsPath,relationships);
    writesStandaloneLogo = true;
    changed=true;
  }
  if(!changed)return bytes;
  if (writesStandaloneLogo) zip.file(SIG_MEDIA_PATH, officialLogo ?? await getOfficialSigLogo(logoOverride));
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

/** Update recognized banner image objects without moving any PDF page content. */
export async function normalizeLetterheadPdfLogo(bytes:Uint8Array,category:string|undefined|null,logoOverride?:Uint8Array) {
  if (!shouldNormalizeSigLetterhead(category)) return bytes;
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const logo = await getOfficialSigLogo(logoOverride);
  let changed = false;
  for (const [ref, stream] of pdf.context.enumerateIndirectObjects()) {
    if (!(stream instanceof PDFRawStream) || stream.dict.get(PDFName.of('Subtype')) !== PDFName.of('Image')) continue;
    const width = Number(stream.dict.get(PDFName.of('Width'))?.toString());
    const height = Number(stream.dict.get(PDFName.of('Height'))?.toString());
    if (!(width / height >= 4 && width * height <= 16_000_000)) continue;
    const filter = stream.dict.get(PDFName.of('Filter'));
    const colorSpace = stream.dict.lookup(PDFName.of('ColorSpace'));
    const icc = colorSpace instanceof PDFArray && colorSpace.get(0) === PDFName.of('ICCBased')
      ? pdf.context.lookup(colorSpace.get(1)) : undefined;
    const rgb = colorSpace === PDFName.of('DeviceRGB') ||
      (icc instanceof PDFRawStream && icc.dict.get(PDFName.of('N'))?.toString() === '3');
    if (stream.dict.has(PDFName.of('Mask')) || stream.dict.has(PDFName.of('Decode'))) continue;
    const replacement = await (async () => {
      if (filter === PDFName.of('DCTDecode')) return replaceCombinedSigLogo(stream.getContents(), logo);
      if (filter !== PDFName.of('FlateDecode') || stream.dict.has(PDFName.of('DecodeParms')) ||
          !rgb ||
          stream.dict.get(PDFName.of('BitsPerComponent'))?.toString() !== '8') return;
      const pixels = decodePDFRawStream(stream).decode();
      if (pixels.length !== width * height * 3) return;
      const image = await sharp(pixels, { raw: { width, height, channels: 3 } }).png().toBuffer();
      return replaceCombinedSigLogo(image, logo);
    })().catch(() => undefined);
    if (!replacement) continue;
    const pixels = await sharp(replacement).removeAlpha().raw().toBuffer();
    const image = pdf.context.flateStream(pixels, {
      Type: 'XObject', Subtype: 'Image', Width: width, Height: height, ColorSpace: 'DeviceRGB', BitsPerComponent: 8,
    });
    const mask = stream.dict.get(PDFName.of('SMask'));
    if (mask) image.dict.set(PDFName.of('SMask'), mask);
    const originalColorSpace = stream.dict.get(PDFName.of('ColorSpace'));
    if (filter === PDFName.of('FlateDecode') && originalColorSpace) {
      image.dict.set(PDFName.of('ColorSpace'), originalColorSpace);
    }
    pdf.context.assign(ref, image);
    changed = true;
  }
  return changed ? new Uint8Array(await pdf.save()) : bytes;
}

export async function validateLetterhead(bytes:Uint8Array) {
  await inspectDocument(bytes,'DOCX',0,[],false,false);
  const zip=await JSZip.loadAsync(bytes);
  const body=await zip.file('word/document.xml')?.async('string');
  if(!body||!/<w:body\b/.test(body))throw new Error('Struktur DOCX kop tidak valid.');
  const relations=await Promise.all(zip.file(/\.rels$/).map(file=>file.async('string')));
  if(relations.some(xml=>/TargetMode\s*=\s*["']External["']/i.test(xml)))throw new Error('Gunakan kop dengan gambar lokal di dalam DOCX.');
  for(const xml of relations)for(const [entry] of xml.matchAll(/<Relationship\b[^>]*>/g)){
    if(!/\/image["']/.test(entry))continue;
    const target=entry.match(/\bTarget=["']([^"']+)["']/)?.[1];
    if(target?.startsWith('media/')&&!zip.file('word/'+target))throw new Error('Aset gambar DOCX kop tidak lengkap.');
  }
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

/** Verify that the entire uploaded template can be populated before activation. */
export async function validateMasterTemplate(bytes:Uint8Array,code:string,variant:LetterheadVariant) {
  await validateLetterhead(bytes);
  const {generateLetterDocx}=await import('@/lib/docx-generator');
  const billing=code==='Tag';
  const internal=code==='IN';
  const kind=billing?'BILLING':internal?'INTERNAL':'EXTERNAL';
  const draft=await generateLetterDocx({
    officialNumber:'{{OFFICIAL_NUMBER}}',
    r05:{kind,city:'Kota Uji',senderName:'Pengirim Uji',senderTitle:'Jabatan Pengirim',
      dispositionRecipientTitle:variant==='WITH_DISPOSITION'?'Jabatan Penerima':undefined},
    letterDate:'1 Januari 2026',subject:'Perihal Uji',recipientName:'Penerima Uji',recipientPosition:'Jabatan Penerima',
    recipientOrg:'Instansi Uji',recipientAddress:'Alamat Uji',contentHtml:'<p>Isi surat uji</p>',
    signers:[{name:'Pejabat Pengirim',title:'Jabatan Pengirim'},{name:'Pejabat Penerima',title:'Jabatan Penerima'}],
    signatureCount:billing?2:1,signaturePlaceholders:true,
    billing:billing?{bankName:'Bank Uji',accountHolder:'Pemilik Uji',accountNumber:'0001',fromTitle:'Pengirim Uji',toTitle:'Penerima Uji',
      items:[{documentNumber:'001',description:'Rincian Uji',amount:1000},{documentNumber:'002',description:'Rincian Uji 2',amount:2000}]}:undefined,
  },bytes);
  await inspectDocument(draft,'DOCX',billing?2:1,[]);
}

export async function getLetterhead(code:string, variant:LetterheadVariant='STANDARD') {
  const db=createAdminClient();
  const {data,error}=await db.from('letter_templates')
    .select('id,version,template_path,template_hash,letter_types!inner(code)')
    .eq('letter_types.code',code).eq('template_variant',variant).eq('is_active',true).not('template_path','is',null).maybeSingle();
  if(error)throw new Error('Master kop belum dapat dimuat.');
  if(!data)throw new Error(`Kop aktif untuk ${code} (${variant}) belum tersedia. Hubungi Super Admin melalui Master Persuratan.`);
  const bytes=await downloadLetterhead(data.template_path,data.template_hash);
  await validateLetterhead(bytes);
  return {bytes,id:data.id as string,version:data.version as number,hash:data.template_hash as string};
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
