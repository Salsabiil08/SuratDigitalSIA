import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {it,expect,vi} from 'vitest';
vi.mock('next/navigation',()=>({useRouter:()=>({push:vi.fn(),refresh:vi.fn()})}));
vi.mock('@/components/ui/rich-text-editor',()=>({RichTextEditor:()=> <div/>}));
vi.mock('@/server/actions/workflow',()=>({getWorkflowOptions:vi.fn(),getWorkflowLetter:vi.fn()}));
import {LetterEditor} from '../src/components/letters/letter-editor';
function render(finance:boolean,source:'UPLOAD'|'CREATE'='UPLOAD',existing=false){
 const options:any={user:{id:'maker',position:{code:'STF',level:1},unit:{id:finance?'finance':'accounting',name:'Unit'}},financeUnitId:'finance',people:[{id:'sm',name:'SM',title:'Senior Manager',level:3,position:'SM',signer:true},{id:'dir',name:'Dirut',title:'Direktur Utama',level:4,position:'DIR',signer:true}],banks:[],categories:[],reviewRules:[],reviewerGrants:[],approverGrants:[]};
 const data:any=existing?{letter:{id:'l',source,type:{code:'Tag'},subject:'Tagihan',signer_ids:['sm','dir'],mandatory_approver_ids:['sm','dir'],letter_date:'2026-11-24'},versions:[],items:[],billing:{bank_id:'',account_number:'',payee_name:''},dispositionContext:{tasks:[]},replyContext:{links:[]}}:undefined;
 return renderToStaticMarkup(<LetterEditor source={source} id={existing?'l':undefined} initialData={data} initialOptions={options}/>);
}
it('offers billing import to Finance and keeps the initial type selectable',()=>{const html=render(true);expect(html).toContain('value="Tag"');expect(html).toContain('Surat Pengantar Tagihan');expect(html.match(/<select[^>]*id="letter-type"[^>]*>/)?.[0]).not.toMatch(/\sdisabled(?:=|>)/);});
it('only offers billing to Finance for both entry points',()=>{expect(render(false)).not.toContain('value="Tag"');expect(render(false)).not.toContain('attachment-file');expect(render(true,'CREATE')).toContain('value="Tag"');});
it('billing import omits repeated payment details and keeps signing, attachment and type guards',()=>{const html=render(true,'UPLOAD',true);expect(html).not.toContain('Data Pencatatan Tagihan');expect(html).not.toContain('Rincian Permintaan Pembayaran');expect(html).not.toContain('payment-payee');expect(html.indexOf('Ganti Dokumen Impor')).toBeGreaterThan(html.indexOf('Data Surat')); expect(html).toContain('Lampiran bukti tagihan (wajib');expect(html).toContain('Dua tanda tangan berurutan');expect(html).toContain('Ganti Dokumen Impor');expect(html.match(/<select[^>]*id="letter-type"[^>]*>/)?.[0]).toMatch(/\sdisabled(?:=|>)/);});

it('create billing retains the full authored-letter details',()=>{const html=render(true,'CREATE',true);expect(html).toContain('Rincian Permintaan Pembayaran');expect(html).toContain('Rekening Pembayaran');expect(html).not.toContain('payment-payee');expect(html).not.toContain('Kalimat Pengantar Pembayaran');expect(html).not.toContain('Unduh kop DOCX');expect(html).toContain('Belum ada bank aktif');expect(html).not.toContain('Tambah rekening dari Master Bank');});
