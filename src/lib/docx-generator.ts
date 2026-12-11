import { displayPositionTitle, nameWithPosition } from '@/domain/person-identity';
import {terbilangRupiah} from '../domain/terbilang';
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
 const title=displayPositionTitle(data.r05?.senderTitle||data.signerTitle||'')||'';
 const recipient=data.recipientName||'';
 const position=data.recipientPosition||'';
 const body=data.contentText??htmlText(data.contentHtml||'');
 const city=data.r05?.city||'Aceh Besar';
 const date=data.letterDate||'';
 const signature=(n:number)=>data.signaturePlaceholders&&(data.signatureCount||0)>=n?'{{SIGNATURE_'+n+'}}':'';
 const stamp=data.signaturePlaceholders&&data.signatureCount?'{{STAMP}}':'';
 const org=(data.recipientOrg||'').split('\n');
 const v:Values={
 '{{OFFICIAL_NUMBER}}':number,'{{NOMOR_SURAT}}':number,'{{letter_number}}':number,
 '[Kota]':city,'{{KOTA}}':city,'{{city}}':city,'[Tanggal Surat]':date,'{{TANGGAL}}':date,'{{letter_date}}':date,
 '[Nama dan Jabatan Penerima]':nameWithPosition(recipient,position)||'','{{NAMA_PENERIMA}}':recipient,'{{JABATAN_PENERIMA}}':position,
 '[Nama dan Jabatan Pengirim Resmi]':nameWithPosition(sender,title)||'','{{NAMA_PENGIRIM}}':sender,'{{JABATAN_PENGIRIM}}':title,
 '[Perihal Surat]':data.subject||'','{{PERIHAL_SURAT}}':data.subject||'','{{subject}}':data.subject||'',
 '[Isi Surat]':body,'{{ISI_SURAT}}':body,'{{PENUTUP_SURAT}}':'','{{body}}':body,
 '[Nama Pengirim Resmi]':sender,'{{JABATAN_PENERIMA_DISPOSISI}}':data.r05?.dispositionRecipientTitle||'',
 '{{recipient_name}}':recipient,'{{recipient_company}}':org[0]||'','{{recipient_address}}':org.slice(1).join('\n'),
 '{{attachment_count}}':String(data.attachmentCount??0),'{{sender_name}}':sender,'{{sender_position}}':title,
 '{{signature}}':signature(1),'{{stamp}}':stamp
 };
 const seen=new Set<string>();
 if(data.billing){
  const b=data.billing;
  const total=b.items.reduce((s,i)=>s+Math.round(Number(i.amount)*100),0)/100;
  const money=(n:number)=>n.toLocaleString('id-ID',{maximumFractionDigits:2});
  Object.assign(v,{'{{payment_bank}}':Array.from(new Set(b.items.map(i=>i.bankName||b.bankName))).join(', '),
   '{{total_amount}}':money(total),'{{amount_in_words}}':terbilangRupiah(total),
   '{{director_name}}':data.signers?.[1]?.name||'','{{finance_manager_name}}':data.signers?.[0]?.name||'',
   '{{director_signature}}':signature(2),'{{finance_manager_signature}}':signature(1),
   'Direktur Utama PT Semen Indonesia Aceh':b.toTitle,'SM Finance & Accounting PT Semen Indonesia Aceh':b.fromTitle});
  let rows=0;
  xml=xml.replace(/<w:tr(?=[\s>])[^>]*>[\s\S]*?<\/w:tr>/g,row=>{
   if(!plain(row).includes('{{#billing_items}}'))return row;
   rows++;
   return b.items.map((item,i)=>fill(row,{'{{#billing_items}}':'','{{/billing_items}}':'','{{item.no}}':String(i+1),
    '{{item.document_no}}':item.documentNumber||'','{{item.description}}':item.description||'','{{item.recipient}}':item.payeeName||b.accountHolder,
    '{{item.bank}}':item.bankName||b.bankName,'{{item.account_number}}':item.accountNumber||b.accountNumber,'{{item.amount}}':money(Number(item.amount))},seen)).join('');
  });
  if(rows!==1)throw new Error('Master tagihan harus memiliki satu baris placeholder billing_items.');
 }
 xml=fill(xml,v,seen);
 if(!['{{OFFICIAL_NUMBER}}','{{NOMOR_SURAT}}','{{letter_number}}'].some(k=>seen.has(k)))throw new Error('Master kop tidak memiliki placeholder nomor surat.');
 if(!data.billing&&!['[Isi Surat]','{{ISI_SURAT}}','{{body}}'].some(k=>seen.has(k)))throw new Error('Master kop tidak memiliki placeholder isi surat.');
 if(data.signaturePlaceholders)for(let n=1;n<=(data.signatureCount||0);n++){
  const marker='{{SIGNATURE_'+n+'}}';
  if(!xml.includes(marker)){
   if(data.r05?.kind!=='INTERNAL')throw new Error('Master kop tidak memiliki area tanda tangan yang diperlukan.');
   const nameToken=seen.has('[Nama Pengirim Resmi]')?'[Nama Pengirim Resmi]':'{{NAMA_PENGIRIM}}';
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
 zip.file('word/document.xml',xml);
 return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}
