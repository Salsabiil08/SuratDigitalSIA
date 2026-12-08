import JSZip from 'jszip';
import { expect, it } from 'vitest';
import { normalizeLetterheadLogos } from '../src/server/letterhead';

const drawing=(name:string,cx:number,cy:number)=>`<w:p><w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr name="${name}"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="${name}"/></pic:blipFill><pic:spPr><a:xfrm><a:ext cx="${cx}" cy="${cy}"/></a:xfrm></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;

it('resizes only the left SIG logo and preserves SIA logo and header layout',async()=>{
  const zip=new JSZip();
  zip.file('word/document.xml','<w:document><w:body><w:sectPr><w:headerReference r:id="rId1"/></w:sectPr></w:body></w:document>');
  const sig=drawing('SIG',900000,450000);
  const sia=drawing('SIA',1500000,450000);
  zip.file('word/header1.xml',`<w:hdr><w:tbl><w:tr><w:tc><w:tcPr></w:tcPr>${sig}</w:tc><w:tc><w:tcPr></w:tcPr>${sia}</w:tc></w:tr></w:tbl></w:hdr>`);
  const original=new Uint8Array(await zip.generateAsync({type:'uint8array'}));
  const normalized=await normalizeLetterheadLogos(original);
  const result=await JSZip.loadAsync(normalized);
  const header=await result.file('word/header1.xml')!.async('string');
  const extents=Array.from(header.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"\/>/g),m=>({width:Number(m[1]),height:Number(m[2])}));
  expect(extents).toHaveLength(2);
  expect(extents[0]!.height).toBe(Math.round(0.58*914400));
  expect(extents[0]!.width/extents[0]!.height).toBeCloseTo(2);
  expect(extents[0]!.width).toBe(Math.round(0.58*914400*2));
  expect(extents[1]).toEqual({width:1500000,height:450000});
  expect(header).not.toContain('<w:jc');
  expect(header).not.toContain('<w:vAlign');
  expect(header).toContain(sia);
});

it('leaves a single-logo header unchanged',async()=>{
  const zip=new JSZip();
  zip.file('word/header1.xml',`<w:hdr>${drawing('SIA',1500000,450000)}</w:hdr>`);
  const original=new Uint8Array(await zip.generateAsync({type:'uint8array'}));
  const normalized=await normalizeLetterheadLogos(original);
  expect(Buffer.from(normalized).equals(Buffer.from(original))).toBe(true);
});
