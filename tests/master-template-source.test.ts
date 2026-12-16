import {readFile,writeFile} from 'node:fs/promises';
import JSZip from 'jszip';
import {describe,expect,it,vi} from 'vitest';
import {generateLetterDocx,type LetterDocxData} from '@/lib/docx-generator';
vi.mock('@/server/letter-workflow',async()=>{
 const {createHash}=await import('node:crypto');
 return {hashBytes:(input:Uint8Array)=>createHash('sha256').update(input).digest('hex')};
});

const p=(text:string)=>'<w:p><w:pPr><w:spacing w:after="97"/><w:tabs><w:tab w:val="left" w:pos="813"/></w:tabs></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Georgia"/><w:sz w:val="26"/></w:rPr><w:t>'+text+'</w:t></w:r></w:p>';
const row=(fields:string[])=>'<w:tr>'+fields.map(f=>'<w:tc>'+p(f)+'</w:tc>').join('')+'</w:tr>';
const item=['{{#billing_items}}{{item.no}}','{{item.document_no}}','{{item.description}}','{{item.recipient}}','{{item.bank}}','{{item.account_number}}','{{item.amount}}{{/billing_items}}'];
async function fixture(extra:string) {
 const zip=await JSZip.loadAsync(await readFile('public/templates/template-kop-sia.docx'));
 const original=await zip.file('word/document.xml')!.async('string');
 const margin=original.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/)?.[0];
 if(!margin)throw new Error('Missing fixture section.');
 zip.file('word/document.xml',original.replace(/<w:body>[\s\S]*<\/w:body>/,
  '<w:body>'+p('Judul dari master')+p('{{city}} {{letter_date}}')+
  '<w:p><w:r><w:t>{{letter_</w:t></w:r><w:r><w:t>number}}</w:t></w:r></w:p>'+
  p('{{recipient_name}} {{JABATAN_PENERIMA}}')+p('{{sender_name}} {{sender_position}}')+
  p('{{subject}}')+extra+margin+'</w:body>'));
 return zip.generateAsync({type:'nodebuffer'});
}
const example:LetterDocxData={officialNumber:'TEST-001',letterDate:'14 Desember 2026',recipientName:'Penerima A',recipientPosition:'Jabatan A',
 subject:'Perihal & Uji',contentHtml:'<p><b>Teks tebal</b></p><p>Teks kedua</p>',
 signerName:'Pengirim Uji',signers:[{name:'Pengirim Uji',title:'Pejabat'},{name:'Direktur Uji',title:'Direktur'}]};
const provenance={id:'00000000-0000-4000-8000-000000000001',version:7,hash:'a'.repeat(64)};

describe('Master DOCX as the document source',()=>{
 it.each(['Internal','Disposisi','Eksternal','Tagihan'])('keeps the master layout for %s',async variant=>{
  const billing=variant==='Tagihan';
  const internal=variant==='Internal'||variant==='Disposisi';
  const base=await fixture(billing?'<w:tbl>'+row(item)+'</w:tbl>'+p('{{total_amount}} {{amount_in_words}} {{finance_manager_signature}} {{director_signature}}'):
   p('{{body}}')+(variant==='Disposisi'?p('{{JABATAN_PENERIMA_DISPOSISI}}'):'')+p('{{signature_1}}'));
  const result=await generateLetterDocx({...example,templateVersion:provenance,signatureCount:billing?2:1,signaturePlaceholders:true,
   r05:{kind:billing?'BILLING':internal?'INTERNAL':'EXTERNAL',city:'Sigli',senderName:'Pengirim Uji',senderTitle:'Jabatan Unit',dispositionRecipientTitle:'Jabatan Disposisi'},
   billing:billing?{bankName:'BCA',accountNumber:'0007',accountHolder:'Pemilik',fromTitle:'Finance',toTitle:'Direktur',items:[
    {documentNumber:'A1',description:'Tagihan pertama',amount:100},{documentNumber:'A2',description:'Tagihan kedua',amount:250}]}:undefined,
  },base);
  const input=await JSZip.loadAsync(base);
  const output=await JSZip.loadAsync(result);
  const xml=await output.file('word/document.xml')!.async('string');
  expect(xml).toContain('Judul dari master');
  expect(xml).toContain('TEST-001');
  expect(xml).toContain('Perihal &amp; Uji');
  expect(xml).toContain('w:pos="813"');
  expect(xml).toContain('w:ascii="Georgia"');
  expect(xml).toContain('SIADocs master '+provenance.id+' 7');
  for(const file of Object.keys(input.files).filter(path=>!input.files[path]!.dir&&path!=='word/document.xml'))
   expect(await output.file(file)!.async('nodebuffer')).toEqual(await input.file(file)!.async('nodebuffer'));
  if(billing){expect(xml).toContain('Tagihan kedua');expect(xml.match(/<w:tr>/g)).toHaveLength(2);expect(xml).toContain('0007');expect(xml).toContain('350');}
  else {expect(xml).toMatch(/<w:b\/>[\s\S]*?Teks tebal/);expect(xml).toContain('Teks kedua');}
  if(variant==='Disposisi')expect(xml).toContain('Jabatan Disposisi');
  if(process.env.SIADOCS_VISUAL_DIR){
   const {renderFinalPdf}=await import('@/server/render-final-pdf');
   const dir=process.env.SIADOCS_VISUAL_DIR;
   await writeFile(dir+'/'+variant+'-master.docx',base);
   await writeFile(dir+'/'+variant+'.docx',result);
   await writeFile(dir+'/'+variant+'.pdf',await renderFinalPdf(result));
  }
 },45000);
 it('rejects unknown placeholder, incomplete billing rows, and a missing master',async()=>{
  await expect(generateLetterDocx(example)).rejects.toThrow(/Master kop aktif/);
  await expect(generateLetterDocx(example,await fixture(p('{{body}} {{unknown_field}}')))).rejects.toThrow(/unknown_field/);
  await expect(generateLetterDocx({...example,billing:{bankName:'BCA',accountNumber:'0007',accountHolder:'Pemilik',fromTitle:'Finance',toTitle:'Direktur',items:[]}},
   await fixture('<w:tbl>'+row(['{{#billing_items}}{{/billing_items}}'])+'</w:tbl>'))).rejects.toThrow(/rincian DOCX/);
 });
});

it('materializes the number in header and body and clears unused signing markers',async()=>{
 const {fillOfficialNumber}=await import('@/lib/letter-document');
 const base=await fixture(p('{{body}}')+p('TTD {{signature_1}} {{stamp_1}}'));
 const zip=await JSZip.loadAsync(base);
 const header=await zip.file('word/header1.xml')!.async('string');
 zip.file('word/header1.xml',header.replace(/<\/w:hdr>/,p('{{letter_number}}')+'</w:hdr>'));
 const output=await generateLetterDocx({...example,officialNumber:'{{OFFICIAL_NUMBER}}',signatureCount:1,signaturePlaceholders:true},await zip.generateAsync({type:'nodebuffer'}));
 const numbered=await JSZip.loadAsync(await fillOfficialNumber(output,'DOCX','TEST-002',true));
 expect(await numbered.file('word/header1.xml')!.async('string')).toContain('TEST-002');
 const body=await numbered.file('word/document.xml')!.async('string');
 expect(body).toContain('TEST-002');
 expect(body).not.toMatch(/\{\{(?:OFFICIAL_NUMBER|SIGNATURE_1|STAMP_1)\}\}/);
 expect(body).toContain('TTD ');
});

it('keeps the master alignment and removes only reserved blank lines for an unsigned disposition',async()=>{
 const closing=p('Hormat kami,')+p('')+p('')+p('{{NAMA_PENGIRIM}}');
 const box=p('Disposisi {{JABATAN_PENERIMA_DISPOSISI}}');
 const source=await fixture(p('{{body}}')+closing+box);
 const data:LetterDocxData={...example,r05:{kind:'INTERNAL',senderName:'Pengirim Resmi Uji',senderTitle:'General Manager',dispositionRecipientTitle:'Direktur Utama'}};
 for(const signatureCount of [0,1]){
  const bytes=await generateLetterDocx({...data,signatureCount,signaturePlaceholders:true},source);
  const xml=await (await JSZip.loadAsync(bytes)).file('word/document.xml')!.async('string');
  const blocks=Array.from(xml.matchAll(/<w:p(?=[\s>])[^>]*>[\s\S]*?<\/w:p>/g),m=>m[0]);
  const index=blocks.findIndex(block=>block.includes('Hormat kami,'));
  const sender=blocks.findIndex((block,i)=>i>index&&block.includes('Pengirim Resmi Uji'));
  expect(sender-index).toBe(signatureCount?3:1);
  expect(blocks[index]).toContain('w:pos="813"');
  expect(blocks[sender]).toContain('w:pos="813"');
  expect(xml).toContain('Disposisi Direktur Utama');
  expect(xml.includes('{{SIGNATURE_1}}')).toBe(!!signatureCount);
 }
});

it('keeps authored tables inside the master body and exports merged cells', async () => {
 const base=await fixture(p('{{body}}'));
 const generated=await generateLetterDocx({
  ...example,
  contentHtml:'<p>Pengantar</p><table onclick="alert(1)"><tr><th colspan="2">Rincian</th></tr><tr><td style="width:40%;text-align:right">A</td><td>B</td></tr></table><p>Penutup</p>',
 },base);
 const output=await JSZip.loadAsync(generated);
 const xml=await output.file('word/document.xml')!.async('string');
 expect(xml).toMatch(/Pengantar[\s\S]*<w:tbl>[\s\S]*Rincian[\s\S]*<\/w:tbl>[\s\S]*Penutup/);
 expect(xml).toContain('<w:gridSpan w:val="2"/>');
 expect(xml).toContain('<w:tcW w:type="pct" w:w="2000"/>');
 expect(xml).toContain('<w:jc w:val="right"/>');
 expect(xml).not.toContain('onclick');
 if(process.env.SIADOCS_VISUAL_DIR){
  const {renderFinalPdf}=await import('@/server/render-final-pdf');
  await writeFile(process.env.SIADOCS_VISUAL_DIR+'/Tabel.pdf',await renderFinalPdf(generated));
 }
},45000);

it('keeps user text outside the master token replacement pass', async () => {
 const base=await fixture(p('{{body}}'));
 const generated=await generateLetterDocx({
  ...example,
  contentHtml:'<p>{{subject}}</p><table><tr><td>{{recipient_name}}</td></tr></table>',
 },base);
 const xml=await (await JSZip.loadAsync(generated)).file('word/document.xml')!.async('string');
 expect(xml).toContain('Perihal &amp; Uji');
 expect(xml).toContain('{{subject}}');
 expect(xml).toContain('{{recipient_name}}');
});

it('uses the master body indent as the origin of lists and tables', async () => {
 const base=await fixture(p('{{body}}').replace('</w:pPr>','<w:ind w:left="1560"/></w:pPr>'));
 const result=await generateLetterDocx({
  ...example,contentHtml:'<ol><li>Butir uji</li></ol><table><tr><td>Sel uji</td></tr></table>',
 },base);
 const xml=await (await JSZip.loadAsync(result)).file('word/document.xml')!.async('string');
 expect(xml).toMatch(/<w:ind w:left="1560"\/><\/w:pPr>[\s\S]*Butir uji/);
 expect(xml).toContain('<w:tblInd w:type="dxa" w:w="1560"/>');
 expect(xml).toMatch(/<w:tblW w:type="dxa" w:w="[0-9]+"\/>/);
});
