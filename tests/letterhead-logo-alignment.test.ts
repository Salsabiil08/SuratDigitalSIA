import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { CANONICAL_SIG_REL_ID, canonicalLetterheadSvg } from '../src/lib/letterhead-preview';
import JSZip from 'jszip';
import { expect, it } from 'vitest';
import { normalizeLetterheadLogos, shouldNormalizeSigLetterhead } from '../src/server/letterhead';
import { SIG_LOGO_BASE64 } from '../src/lib/sig-logo-asset';

const drawing=(name:string,cx:number,cy:number)=>'<w:p><w:r><w:drawing><wp:inline><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr name="'+name+'"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="'+name+'"/></pic:blipFill><pic:spPr><a:xfrm><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';

it('replaces only the official SIG image and preserves the logo box and all other header content',async()=>{
  const zip=new JSZip();
  zip.file('[Content_Types].xml','<Types></Types>');
  zip.file('word/document.xml','<w:document><w:body><w:sectPr><w:headerReference r:id="rId1"/></w:sectPr></w:body></w:document>');
  const sig=drawing('SIG',900000,450000);
  const sia=drawing('SIA',1500000,450000);
  const decoration=drawing('DECORATION',300000,300000);
  zip.file('word/header1.xml','<w:hdr><w:tbl><w:tr><w:tc><w:tcPr></w:tcPr>'+sig+'</w:tc><w:tc><w:tcPr></w:tcPr>'+sia+'</w:tc><w:tc>'+decoration+'</w:tc></w:tr></w:tbl></w:hdr>');
  zip.file('word/_rels/header1.xml.rels','<Relationships><Relationship Id="SIG" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/sig-old.png"/><Relationship Id="SIA" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/sia.png"/></Relationships>');
  zip.file('word/media/sig-old.png',Buffer.from([1,2,3]));
  zip.file('word/media/sia.png',Buffer.from([4,5,6]));
  const original=new Uint8Array(await zip.generateAsync({type:'uint8array'}));
  const officialLogo=Buffer.from(SIG_LOGO_BASE64,'base64');
  const normalized=await normalizeLetterheadLogos(original,officialLogo);
  const result=await JSZip.loadAsync(normalized);
  const header=await result.file('word/header1.xml')!.async('string');
  const relationships=await result.file('word/_rels/header1.xml.rels')!.async('string');
  const extents=Array.from(header.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"\/>/g),m=>({width:Number(m[1]),height:Number(m[2])}));
  expect(extents).toEqual([
    {width:900000,height:450000},
    {width:1500000,height:450000},
    {width:300000,height:300000},
  ]);
  expect(header).not.toContain('<a:srcRect');
  expect(relationships).toContain('Target="media/siadocs-sig-official.png"');
  expect(relationships).toContain('Id="SIA"');
  expect(relationships).toContain('Target="media/sia.png"');
  expect(Buffer.from(await result.file('word/media/siadocs-sig-official.png')!.async('nodebuffer'))).toEqual(officialLogo);
  expect(await result.file('word/media/sia.png')!.async('nodebuffer')).toEqual(Buffer.from([4,5,6]));
  expect((await result.file('[Content_Types].xml')!.async('string'))).toContain('Extension="png"');
  expect(header).toContain(sia);
  expect(header).toContain(decoration);
});

it('leaves a single-logo header unchanged',async()=>{
  const zip=new JSZip();
  zip.file('word/header1.xml','<w:hdr>'+drawing('SIA',1500000,450000)+'</w:hdr>');
  const original=new Uint8Array(await zip.generateAsync({type:'uint8array'}));
  const normalized=await normalizeLetterheadLogos(original);
  expect(Buffer.from(normalized).equals(Buffer.from(original))).toBe(true);
});

it('limits SIG logo replacement to external and billing standard masters',()=>{
  expect(shouldNormalizeSigLetterhead('EXTERNAL','STANDARD')).toBe(true);
  expect(shouldNormalizeSigLetterhead('BILLING','STANDARD')).toBe(true);
  expect(shouldNormalizeSigLetterhead('INTERNAL','STANDARD')).toBe(false);
  expect(shouldNormalizeSigLetterhead('INTERNAL','WITH_DISPOSITION')).toBe(false);
  expect(shouldNormalizeSigLetterhead('EXTERNAL','WITH_DISPOSITION')).toBe(false);
  expect(shouldNormalizeSigLetterhead('INTERNAL')).toBe(false);
});

it('uses the pinned supplied SIG PNG asset',()=>{
  const png=Buffer.from(SIG_LOGO_BASE64,'base64');
  expect(png.subarray(0,8)).toEqual(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
});

it('replaces the grouped Word SIG artwork in the bundled letterhead and its preview', async () => {
  const source = await readFile('public/templates/template-kop-sia.docx');
  const original = await JSZip.loadAsync(source);
  const normalized = await normalizeLetterheadLogos(source);
  const result = await JSZip.loadAsync(normalized);
  const header = await result.file('word/header1.xml')!.async('string');
  const originalHeader = await original.file('word/header1.xml')!.async('string');
  const relationships = await result.file('word/_rels/header1.xml.rels')!.async('string');

  expect(header.match(new RegExp(`r:embed="${CANONICAL_SIG_REL_ID}"`, 'g'))).toHaveLength(1);
  expect(relationships).toContain(`Id="${CANONICAL_SIG_REL_ID}"`);
  expect(relationships).toContain('Target="media/siadocs-sig-official.png"');
  expect(await result.file('word/media/siadocs-sig-official.png')!.async('nodebuffer'))
    .toEqual(Buffer.from(SIG_LOGO_BASE64, 'base64'));
  for (const group of ['Group 24', 'Group 1', 'Group 4', 'Group 8', 'Group 41']) {
    expect(header).not.toContain(`name="${group}"`);
  }
  const sia = (xml: string) => xml.match(/<mc:AlternateContent\b[\s\S]*?<\/mc:AlternateContent>/g)
    ?.filter(group => /name="Group (44|54|50)"/.test(group));
  expect(sia(header)).toHaveLength(3);
  expect(sia(header)).toEqual(sia(originalHeader));
  expect(await result.file('word/document.xml')!.async('nodebuffer'))
    .toEqual(await original.file('word/document.xml')!.async('nodebuffer'));
  expect(await normalizeLetterheadLogos(normalized)).toBe(normalized);

  const svg = (xml: string) => canonicalLetterheadSvg(xml, createHash('sha256').update(xml).digest('hex'), SIG_LOGO_BASE64);
  expect(svg(header)).toContain(`href="data:image/png;base64,${SIG_LOGO_BASE64}"`);
  expect(svg(header)).not.toContain('translate(23.05 37.1)');
  expect(svg(header)).toContain('translate(419.45 17.3)');
  expect(svg(originalHeader)).toContain('translate(23.05 37.1)');
});

it('revises the SIG pixels in a combined DOCX banner and preserves the original placement and other artwork', async () => {
  const { default: sharp } = await import('sharp');
  const { normalizeLetterheadPdfLogo } = await import('../src/server/letterhead');
  const banner = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="100">
    <path fill="white" d="M0 0h600v100H0z"/>
    <path fill="red" d="M22 19l10-10 10 10h-6l-4-4-4 4z M450 0l25 25h-50z"/>
    <path d="M0 22h20v21H0z M29 22h6v24h-6z M43 22h21v24H43z M121 71h350v3H121z M0 98h600v1H0z"/>
    </svg>`)).png().toBuffer();
  const zip = new JSZip();
  const header = '<w:hdr>' + drawing('Picture 1', 5890000, 980000) + '</w:hdr>';
  const rels = '<Relationships><Relationship Id="Picture 1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/banner.png"/></Relationships>';
  zip.file('word/header1.xml', header);
  zip.file('word/_rels/header1.xml.rels', rels);
  zip.file('word/media/banner.png', banner);
  const docx = await zip.generateAsync({type: 'uint8array'});
  const result = await JSZip.loadAsync(await normalizeLetterheadLogos(docx));
  expect(await result.file('word/header1.xml')!.async('string')).toBe(header);
  expect(await result.file('word/media/banner.png')!.async('nodebuffer')).toEqual(banner);
  const updatedPath = (await result.file('word/_rels/header1.xml.rels')!.async('string'))
    .match(/Target="(media\/siadocs-combined-sig-[^"]+)"/)?.[1];
  const updated = await result.file('word/' + updatedPath)!.async('nodebuffer');
  const unchanged = (input: Buffer) => sharp(input)
    .extract({left: 70, top: 0, width: 530, height: 100}).ensureAlpha().raw().toBuffer();
  expect(await unchanged(updated)).toEqual(await unchanged(banner));
  expect(updated).not.toEqual(banner);

  // A DOCX generated when the wide relationship pointed at the standalone logo
  // still has its original media entry and can be restored in the served copy.
  zip.file('word/_rels/header1.xml.rels', rels.replace('banner.png', 'siadocs-sig-official.png'));
  zip.file('word/media/siadocs-sig-official.png', Buffer.from(SIG_LOGO_BASE64, 'base64'));
  const recovered = await JSZip.loadAsync(await normalizeLetterheadLogos(await zip.generateAsync({type: 'uint8array'})));
  expect(await recovered.file('word/' + updatedPath)!.async('nodebuffer')).toEqual(updated);

  const pdf = await PDFDocument.create();
  const page = pdf.addPage();
  const picture = await pdf.embedPng(banner);
  page.drawImage(picture, { x: 20, y: 750, width: 500, height: 83 });
  const stored = await pdf.save();
  expect(await normalizeLetterheadPdfLogo(stored, 'INTERNAL')).toBe(stored);
  const served = await PDFDocument.load(await normalizeLetterheadPdfLogo(stored, 'BILLING'));
  const image = served.context.lookup(picture.ref) as PDFRawStream;
  expect(image.dict.get(PDFName.of('Width'))?.toString()).toBe('600');
  const rgb = decodePDFRawStream(image).decode();
  expect(Buffer.from(rgb)).toEqual(await sharp(updated).removeAlpha().raw().toBuffer());
  const originalPdf = await PDFDocument.load(stored);
  const contents = (document: PDFDocument) => document.getPage(0).node.Contents()!.toString();
  expect(contents(served)).toBe(contents(originalPdf));
});
