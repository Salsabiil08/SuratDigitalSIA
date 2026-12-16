import { displayPositionTitle, nameWithPosition } from '@/domain/person-identity';
import {terbilangRupiah} from '../domain/terbilang';
import {richTextDocxBlocks} from './rich-docx';
import JSZip from 'jszip';

export interface SignerInfo {
  name: string;
  title: string;
  role?: string;
}

export interface LetterDocxData {
  r05?: {
    kind: 'INTERNAL' | 'EXTERNAL' | 'BILLING';
    city?: string;
    senderName: string;
    senderTitle: string;
    dispositionRecipientTitle?: string;
  };
  billing?: {
    bankName: string;
    accountNumber: string;
    accountHolder: string;
    fromTitle: string;
    toTitle: string;
    items: import('../domain/billing').BillingItem[];
  };
  attachmentCount?: number;
  officialNumber?: string;
  letterDate?: string;
  subject?: string;
  recipientName?: string;
  recipientPosition?: string;
  recipientOrg?: string;
  recipientAddress?: string;
  templateVersion?: {id:string;version:number;hash:string};
  contentHtml?: string;
  contentText?: string;
  signerName?: string;
  signerTitle?: string;
  fromUnit?: string;
  signatureCount?: number; // 0 = Internal, 1 = Eksternal (1 ttd), 2 = Tagihan (2 ttd)
  signers?: SignerInfo[];
  signaturePlaceholders?: boolean;
}


const escapeXml = (s:string) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const decode = (s:string) => s.replace(/&(?:amp|lt|gt|quot|apos);/g,m=>(({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"} as Record<string,string>)[m] || m));
type Values = Record<string,string>;
const paragraphs=/<w:p(?=[\s>])[^>]*>[\s\S]*?<\/w:p>/g;
const texts=/<w:t(?=[\s>])[^>]*>([\s\S]*?)<\/w:t>/g;
function plain(xml:string){return Array.from(xml.matchAll(texts),m=>decode(m[1]??'')).join('');}
// Replace tokens across Word runs, keeping the first run's formatting and all surrounding XML.
function fill(xml:string,values:Values,seen:Set<string>){
 return xml.replace(paragraphs,p=>{
  const nodes=Array.from(p.matchAll(texts));
  const parts=nodes.map(n=>decode(n[1]??''));
  const joined=parts.join('');
  const tokens=Object.keys(values).sort((a,b)=>b.length-a.length);
  const matches:Array<{start:number;end:number;key:string}>=[];
  for(let i=0;i<joined.length;){
   const key=tokens.find(k=>joined.startsWith(k,i));
   if(key){matches.push({start:i,end:i+key.length,key});i+=key.length;}else i++;
  }
  const offsets=parts.map((_,i)=>parts.slice(0,i).reduce((s,v)=>s+v.length,0));
  for(const m of matches.reverse()){
   seen.add(m.key);
   for(let i=parts.length-1;i>=0;i--){
    const a=offsets[i]!,b=a+(nodes[i]![1]??'').replace(/&(?:amp|lt|gt|quot|apos);/g,'x').length;
    if(m.start>=b||m.end<=a)continue;
    parts[i]=parts[i]!.slice(0,Math.max(0,m.start-a))+(m.start>=a?(values[m.key]??''):'')+parts[i]!.slice(Math.min(b-a,m.end-a));
   }
  }
  if(!matches.length)return p;
  let i=0;
  return p.replace(texts,()=>'<w:t xml:space="preserve">'+escapeXml(parts[i++]??'').replace(/\r?\n/g,'</w:t><w:br/><w:t xml:space="preserve">')+'</w:t>');
 });
}
function htmlText(html:string){return decode(html.replace(/<br\s*\/?>/gi,'\n').replace(/<\/(?:p|div|li|h[1-6])>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&nbsp;/g,' ')).trim();}
export async function generateLetterDocx(data:LetterDocxData,masterTemplate?:Uint8Array):Promise<Buffer>{
 if(!masterTemplate)throw new Error('Master kop aktif belum tersedia.');
 const zip=await JSZip.loadAsync(masterTemplate);
 let xml=await zip.file('word/document.xml')?.async('string');
 if(!xml)throw new Error('Struktur DOCX master tidak valid.');
 const number=data.officialNumber||'{{OFFICIAL_NUMBER}}';
 const sender=data.r05?.senderName||data.signerName||'';
 const title=data.r05?.senderTitle||displayPositionTitle(data.signerTitle||'')||'';
 const recipient=data.recipientName||'';
 const position=data.recipientPosition||'';
 const body=data.contentText??htmlText(data.contentHtml||'');
 const city=data.r05?.city||'';
 const date=data.letterDate||'';
 const signature=(n:number)=>data.signaturePlaceholders&&(data.signatureCount||0)>=n?'{{SIGNATURE_'+n+'}}':'';
 const stamp=data.signaturePlaceholders&&data.signatureCount?(data.billing?'{{STAMP_2}}':'{{STAMP}}'):'';
 const org=(data.recipientOrg||'').split('\n');
 const bodyKeys=['[Isi Surat]','{{ISI_SURAT}}','{{body}}'];
 const v:Values={
 '{{OFFICIAL_NUMBER}}':number,'{{NOMOR_SURAT}}':number,'{{letter_number}}':number,
 '[Kota]':city,'{{KOTA}}':city,'{{city}}':city,'[Tanggal Surat]':date,'{{TANGGAL}}':date,'{{letter_date}}':date,
 '[Nama dan Jabatan Penerima]':nameWithPosition(recipient,position)||'','{{NAMA_PENERIMA}}':recipient,'{{JABATAN_PENERIMA}}':position,
 '[Nama dan Jabatan Pengirim Resmi]':nameWithPosition(sender,title)||'','{{NAMA_PENGIRIM}}':sender,'{{JABATAN_PENGIRIM}}':title,
 '[Perihal Surat]':data.subject||'','{{PERIHAL_SURAT}}':data.subject||'','{{subject}}':data.subject||'',
 '[Isi Surat]':body,'{{ISI_SURAT}}':body,'{{PENUTUP_SURAT}}':'','{{body}}':body,
 '[Nama Pengirim Resmi]':sender,'{{JABATAN_PENERIMA_DISPOSISI}}':data.r05?.dispositionRecipientTitle||'',
 '{{recipient_name}}':recipient,'{{recipient_company}}':org[0]||'','{{recipient_address}}':data.recipientAddress??org.slice(1).join('\n'),
 '{{attachment_count}}':String(data.attachmentCount??0),'{{sender_name}}':sender,'{{sender_position}}':title,
 '{{signature}}':signature(1),'{{stamp}}':stamp,
 '[Lampiran]':String(data.attachmentCount??0),'[Nama Perusahaan/Instansi]':org[0]||'','[Alamat Penerima]':data.recipientAddress??org.slice(1).join('\n'),
 '[Nama Penandatangan]':data.signers?.[0]?.name||data.signerName||sender,
 '[Jabatan Penandatangan]':data.signers?.[0]?.title||data.signerTitle||title,
 '{{signer_name}}':data.signers?.[0]?.name||data.signerName||sender,
 '{{signer_position}}':data.signers?.[0]?.title||data.signerTitle||title,
 '{{signature_1}}':signature(1),'{{signature_2}}':signature(2),
 '{{stamp_1}}':signature(1)?'{{STAMP_1}}':'','{{stamp_2}}':signature(2)?'{{STAMP_2}}':''
 };
 const seen=new Set<string>();
 for(const n of [1,2])v['{{SIGNATURE_'+n+'}}']=signature(n);
 v['{{STAMP}}']=stamp;
 for(const n of [1,2])v['{{STAMP_'+n+'}}']=signature(n)?'{{STAMP_'+n+'}}':'';
 if(data.billing){
  const b=data.billing;
  const total=b.items.reduce((s,i)=>s+Math.round(Number(i.amount)*100),0)/100;
  const money=(n:number)=>n.toLocaleString('id-ID',{maximumFractionDigits:2});
  Object.assign(v,{'{{payment_bank}}':Array.from(new Set(b.items.map(i=>i.bankName||b.bankName))).join(', '),
   '{{payment_holder}}':b.accountHolder,'{{payment_account_number}}':b.accountNumber,
   '{{total_amount}}':money(total),'{{amount_in_words}}':terbilangRupiah(total),
   '{{director_name}}':data.signers?.[1]?.name||'','{{finance_manager_name}}':data.signers?.[0]?.name||'',
   '{{director_signature}}':signature(2),'{{finance_manager_signature}}':signature(1),
   'Direktur Utama PT Semen Indonesia Aceh':b.toTitle,'SM Finance & Accounting PT Semen Indonesia Aceh':b.fromTitle});
  let rows=0;
  xml=xml.replace(/<w:tr(?=[\s>])[^>]*>[\s\S]*?<\/w:tr>/g,row=>{
   if(!plain(row).includes('{{#billing_items}}'))return row;
   rows++;
   if(!['{{item.no}}','{{item.document_no}}','{{item.description}}','{{item.recipient}}','{{item.bank}}','{{item.account_number}}','{{item.amount}}','{{/billing_items}}'].every(token=>plain(row).includes(token)))throw new Error('Baris rincian DOCX tagihan belum memiliki semua placeholder wajib.');
   return b.items.map((item,i)=>fill(row,{'{{#billing_items}}':'','{{/billing_items}}':'','{{item.no}}':String(i+1),
    '{{item.document_no}}':item.documentNumber||'','{{item.description}}':item.description||'','{{item.recipient}}':item.payeeName||b.accountHolder,'{{item.holder}}':item.payeeName||b.accountHolder,
    '{{item.bank}}':item.bankName||b.bankName,'{{item.account_number}}':item.accountNumber||b.accountNumber,'{{item.amount}}':money(Number(item.amount))},seen)).join('');
  });
  if(rows!==1)throw new Error('Master tagihan harus memiliki satu baris placeholder billing_items.');
 }
 // Keep authored markup out of the master placeholder and signing passes.
 const bodyBlocks = new Map<string, string>();
 if(data.contentHtml&&data.contentText===undefined&&!data.billing){
  // A standalone body token is an editable paragraph prototype. Keep the
  // master's paragraph and default run styling while retaining authored emphasis.
  const rich=richTextDocxBlocks(data.contentHtml,null);
  const templateXml=xml;
  if(rich.length)xml=xml.replace(paragraphs,(p,offset:number)=>{
   const key=bodyKeys.find(token=>plain(p).trim()===token);
   if(!key||/<w:(?:drawing|pict|object)\b/.test(p))return p;
   seen.add(key);
   const start=p.match(/^<w:p(?=[\s>])[^>]*>/)?.[0]||'<w:p>';
   const paragraphStyle=p.match(/<w:pPr(?=[\s>])[^>]*>[\s\S]*?<\/w:pPr>/)?.[0]||'';
   const runStyle=(p.match(/<w:rPr(?=[\s>])[^>]*>([\s\S]*?)<\/w:rPr>/)?.[1]||'');
   const masterIndent=paragraphStyle.match(/<w:ind\b[^>]*\/>/)?.[0]||'';
   const startIndent=Number(masterIndent.match(/w:(?:left|start)="(\d+)"/)?.[1]||0);
   const endIndent=Number(masterIndent.match(/w:(?:right|end)="(\d+)"/)?.[1]||0);
   const section=templateXml.slice(offset).match(/<w:sectPr\b[^>]*>[\s\S]*?<\/w:sectPr>/)?.[0]||'';
   const pageWidth=Number(section.match(/<w:pgSz\b[^>]*\bw:w="(\d+)"/)?.[1]||0);
   const margins=section.match(/<w:pgMar\b[^>]*>/)?.[0]||'';
   const contentWidth=pageWidth-['left','right','gutter'].reduce((sum,side)=>sum+Number(margins.match(new RegExp(`w:${side}="(\\d+)"`))?.[1]||0),0);
   let slot = `<!-- SIADocs body slot ${bodyBlocks.size} -->`;
   while (templateXml.includes(slot) || bodyBlocks.has(slot)) slot = slot.replace(' -->', ' x -->');
   const blocks=startIndent ? richTextDocxBlocks(data.contentHtml!,null,true) : rich;
   bodyBlocks.set(slot, blocks.map(rendered=>{
    if(rendered.startsWith('<w:tbl>')){
     if(!startIndent&&!endIndent)return rendered;
     const width=contentWidth-startIndent-endIndent;
     return rendered.replace(/<w:tblW\b[^>]*\/>/, current=>
      (width>0?`<w:tblW w:type="dxa" w:w="${width}"/>`:current)
      +`<!-- SIADocs body table indent --><w:tblInd w:type="dxa" w:w="${startIndent}"/>`);
    }
    const authored=(rendered.match(/<w:pPr>(.*?)<\/w:pPr>/s)?.[1]||'').replace(
     /<w:ind w:left="(\d+)"\/>/g,(_,amount:string)=>{
      const offset=startIndent+Number(amount);
      if(!masterIndent)return `<w:ind w:left="${offset}"/>`;
      const start=masterIndent.replace(/w:(left|start)="\d+"/,(_attribute,name:string)=>`w:${name}="${offset}"`);
      return start===masterIndent&&!/w:(?:left|start)=/.test(start)?start.replace('/>',` w:left="${offset}"/>`):start;
     }
    );
    const inherited=paragraphStyle.replace(/<w:(spacing|ind|jc)\b[^>]*\/>/g,(markup,tag:string)=>authored.includes('<w:'+tag+' ')?'':markup);
    const style=authored ? (inherited ? inherited.replace(/<\/w:pPr>$/,authored+'</w:pPr>') : '<w:pPr>'+authored+'</w:pPr>') : inherited;
    return start+style+rendered.replace(/^<w:p>.*?<\/w:pPr>/s,'').replace(/<\/w:p>$/,'')
    .replace(/<w:rPr>([\s\S]*?)<\/w:rPr>/g,(_,props:string)=>{
      const emphasis=props;
      const inherited=runStyle.replace(/<w:(rFonts|szCs|sz|b|i|u|strike)\b[^>]*\/>/g,(markup,tag:string)=>emphasis.includes('<w:'+tag)?'':markup);
      return '<w:rPr>'+inherited+emphasis+'</w:rPr>';
    })+'</w:p>';
   }).join(''));
   return slot;
  });
 }
 const sourceTokens=new Set<string>();
 const inspect=(source:string)=>{for(const paragraph of source.matchAll(paragraphs)){
  for(const token of plain(paragraph[0]).matchAll(/\{\{\s*[#/]?[\w.]+\s*\}\}/g))sourceTokens.add(token[0]);
 }};
 // The row prototype is consumed above. Its placeholders must also be validated.
 const originalDocument=await zip.file('word/document.xml')!.async('string');
 // Legacy disposition masters reserve blank paragraphs for a signature.
 // Collapse only that reservation on letters whose workflow has no signature.
 if(data.r05?.kind==='INTERNAL'&&!data.signatureCount&&plain(originalDocument).includes('{{JABATAN_PENERIMA_DISPOSISI}}')){
  const blocks=Array.from(xml.matchAll(paragraphs));
  const layout=(paragraph:string)=>paragraph.match(/<w:pPr(?:\s[^>]*)?>[\s\S]*?<\/w:pPr>/)?.[0]
    .replace(/<w:rPr(?:\s[^>]*)?>[\s\S]*?<\/w:rPr>/g,'')||'';
  for(let i=blocks.length-1;i>=0;i--){
   const greeting=blocks[i]!;
   if(!/^Hormat kami,?$/i.test(plain(greeting[0]).trim()))continue;
   let last=greeting.index!+greeting[0].length;
   const from=last;
   for(const block of blocks.slice(i+1)){
    if(xml.slice(last,block.index).trim())break;
    if(['{{NAMA_PENGIRIM}}','[Nama Pengirim Resmi]','{{sender_name}}'].includes(plain(block[0]).trim())){
     if(last!==from)xml=xml.slice(0,from)+xml.slice(block.index);
     break;
    }
    if(plain(block[0]).trim()||layout(block[0])!==layout(greeting[0])
      ||/<w:(?:drawing|pict|object|fldChar|instrText|tab|br|bookmarkStart|bookmarkEnd|sectPr)\b/.test(block[0].replace(/<w:pPr(?:\s[^>]*)?>[\s\S]*?<\/w:pPr>/,'')))break;
    last=block.index!+block[0].length;
   }
   break;
  }
 }
 inspect(originalDocument);
 xml=fill(xml,v,seen);
 for(const file of zip.file(/^word\/(?:header|footer)\d+\.xml$/)){
  const source=await file.async('string');
  inspect(source);
  const replaced=fill(source,v,seen);
  if(replaced!==source)zip.file(file.name,replaced);
 }
 const unknown=[...sourceTokens].filter(key=>!seen.has(key));
 if(unknown.length)throw new Error('Placeholder DOCX tidak dikenali: '+unknown.slice(0,8).join(', ')+'.');
 if(!['{{OFFICIAL_NUMBER}}','{{NOMOR_SURAT}}','{{letter_number}}'].some(k=>seen.has(k)))throw new Error('Master kop tidak memiliki placeholder nomor surat.');
 if(!data.billing&&!['[Isi Surat]','{{ISI_SURAT}}','{{body}}'].some(k=>seen.has(k)))throw new Error('Master kop tidak memiliki placeholder isi surat.');
 if(data.signaturePlaceholders)for(let n=1;n<=(data.signatureCount||0);n++){
  const marker='{{SIGNATURE_'+n+'}}';
  if(!xml.includes(marker)){
   const externalLegacy=data.r05?.kind==='EXTERNAL'&&seen.has('[Nama Penandatangan]');
   if(data.r05?.kind!=='INTERNAL'&&!externalLegacy)throw new Error('Master kop tidak memiliki area tanda tangan yang diperlukan.');
   const nameToken=externalLegacy?'[Nama Penandatangan]':seen.has('[Nama Pengirim Resmi]')?'[Nama Pengirim Resmi]':'{{NAMA_PENGIRIM}}';
   // Internal masters reserve the space immediately before the sender name.
   const original=await zip.file('word/document.xml')!.async('string');
   const candidates=Array.from(original.matchAll(paragraphs)).filter(p=>plain(p[0]).includes(nameToken));
   const last=candidates[candidates.length-1];
   if(!last)throw new Error('Area pengesahan internal tidak tersedia.');
   const filled=fill(last[0],v,new Set());
   const index=xml.lastIndexOf(filled);
   if(index<0)throw new Error('Area pengesahan internal tidak ditemukan.');
   const run='<w:r><w:t>'+marker+'</w:t><w:br/></w:r>';
   const block=filled.replace(/<w:r(?=[\s>])[^>]*>/,m=>run+m);
   xml=xml.slice(0,index)+block+xml.slice(index+filled.length);
  }
 }
 // Preserve an explicit legacy billing stamp in its master position. Where an
 // old template has no separate stamp slot, put the marker beside its signature.
 if(data.signaturePlaceholders)for(let i=1;i<=(data.signatureCount||0);i++){
  const sign='{{SIGNATURE_'+i+'}}';
  const marker=data.billing?'{{STAMP_'+i+'}}':'{{STAMP}}';
  if(xml.includes(marker))continue;
  xml=xml.replace(texts,(element,text:string)=>text.includes(sign)
   ?element.replace(sign,marker+'</w:t><w:t xml:space="preserve">'+sign):element);
 }
 for (const [slot, blocks] of bodyBlocks) xml = xml.replace(slot, () => blocks);
 const provenance=data.templateVersion;
 const revision=provenance&&/^[a-f0-9-]{36}$/i.test(provenance.id)&&Number.isSafeInteger(provenance.version)&&/^[a-f0-9]{64}$/i.test(provenance.hash)
  ? '<!-- SIADocs master '+provenance.id+' '+provenance.version+' '+provenance.hash+' -->' : '';
 zip.file('word/document.xml',xml.replace(/<w:body(?:\s[^>]*)?>/,tag=>tag+'<!-- SIADocs generated layout -->'+revision));
 return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}
