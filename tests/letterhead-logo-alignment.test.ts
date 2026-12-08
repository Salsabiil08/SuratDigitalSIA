import JSZip from 'jszip';
import { expect, it } from 'vitest';
import { normalizeLetterheadLogos } from '../src/server/letterhead';

const drawing=(name:string,cx:number,cy:number)=>`<w:p><w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr name="${name}"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="${name}"/></pic:blipFill><pic:spPr><a:xfrm><a:ext cx="${cx}" cy="${cy}"/></a:xfrm></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;

it('centers and normalizes both external/billing header logos without changing their aspect ratios',async()=>{
  const zip=new JSZip();
  zip.file('word/document.xml','<w:document><w:body><w:sectPr><w:headerReference r:id="rId1"/></w:sectPr></w:body></w:document>');
  zip.file('word/header1.xml',`<w:hdr><w:tbl><w:tr><w:tc><w:tcPr/></w:tcPr>${drawing('SIG',900000,450000)}</w:tc><w:tc><w:tcPr/></w:tcPr>${drawing('SIA',1500000,450000)}</w:tc></w:tr></w:tbl></w:hdr>`);
  const original=new Uint8Array(await zip.generateAsync({type:'uint8array'}));
  const normalized=await normalizeLetterheadLogos(original);
  const result=await JSZip.loadAsync(normalized);
  const header=await result.file('word/header1.xml')!.async('string');
  const extents=Array.from(header.matchAll(/<wp:extent cx="(\\d+)" cy="(\\d+)"\/>/g),m=>({width:Number(m[1]),height:Number(m[2])}));
  expect(extents).toHaveLength(2);
  expect(extents[0]!.height).toBe(Math.round(0.42*914400));
  expect(extents[1]!.height).toBe(Math.round(0.42*914400));
  expect(extents[0]!.width/extents[0]!.height).toBeCloseTo(2);
  expect(extents[1]!.width/extents[1]!.height).toBeCloseTo(1500000/450000);
  expect((header.match(/<w:jc w:val="center"\/>/g)||[])).toHaveLength(2);
  expect((header.match(/<w:vAlign w:val="center"\/>/g)||[])).toHaveLength(2);
});

it('leaves a single-logo header unchanged',async()=>{
  const zip=new JSZip();
  zip.file('word/header1.xml',`<w:hdr>${drawing('SIA',1500000,450000)}</w:hdr>`);
  const original=new Uint8Array(await zip.generateAsync({type:'uint8array'}));
  const normalized=await normalizeLetterheadLogos(original);
  expect(Buffer.from(normalized).equals(Buffer.from(original))).toBe(true);
});
