import JSZip from 'jszip';
import { expect, it } from 'vitest';
import { normalizeLetterheadLogos } from '../src/server/letterhead';

const drawing=(name:string,cx:number,cy:number)=>`<w:p><w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr name="${name}"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="${name}"/></pic:blipFill><pic:spPr><a:xfrm><a:ext cx="${cx}" cy="${cy}"/></a:xfrm></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;

it('normalizes the first SIG logo even when the header contains more than two images',async()=>{
  const zip=new JSZip();
  zip.file('word/document.xml','<w:document><w:body><w:sectPr><w:headerReference r:id="rId1"/></w:sectPr></w:body></w:document>');
  const sig=drawing('SIG',900000,450000);
  const sia=drawing('SIA',1500000,450000);
  const decoration=drawing('DECORATION',300000,300000);
  zip.file('word/header1.xml',`<w:hdr><w:tbl><w:tr><w:tc><w:tcPr></w:tcPr>${sig}</w:tc><w:tc><w:tcPr></w:tcPr>${sia}</w:tc><w:tc>${decoration}</w:tc></w:tr></w:tbl></w:hdr>`);
  const original=new Uint8Array(await zip.generateAsync({type:'uint8array'}));
  const normalized=await normalizeLetterheadLogos(original);
  const result=await JSZip.loadAsync(normalized);
  const header=await result.file('word/header1.xml')!.async('string');
  const extents=Array.from(header.matchAll(/<wp:extent cx="(\\d+)" cy="(\\d+)"\\/>/g),m=>({width:Number(m[1]),height:Number(m[2])}));
  expect(extents).toHaveLength(3);
  expect(extents[0]!.width).toBe(Math.round(1.35*914400));
  expect(extents[0]!.height).toBe(Math.round(0.675*914400));
  expect(extents[1]).toEqual({width:1500000,height:450000});
  expect(extents[2]).toEqual({width:300000,height:300000});
  expect(header).toContain(sia);
  expect(header).toContain(decoration);
});

it('leaves a single-logo header unchanged',async()=>{
  const zip=new JSZip();
  zip.file('word/header1.xml',`<w:hdr>${drawing('SIA',1500000,450000)}</w:hdr>`);
  const original=new Uint8Array(await zip.generateAsync({type:'uint8array'}));
  const normalized=await normalizeLetterheadLogos(original);
  expect(Buffer.from(normalized).equals(Buffer.from(original))).toBe(true);
});
