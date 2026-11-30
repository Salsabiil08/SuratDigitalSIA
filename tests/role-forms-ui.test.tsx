import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {it,expect,vi} from 'vitest';
vi.mock('next/navigation',()=>({useRouter:()=>({push:vi.fn(),refresh:vi.fn()})}));
vi.mock('@/components/ui/rich-text-editor',()=>({RichTextEditor:()=> <div>Editor</div>}));
vi.mock('@/server/actions/workflow',()=>({getWorkflowOptions:vi.fn(),getWorkflowLetter:vi.fn()}));
import {LetterEditor} from '../src/components/letters/letter-editor';
function render({role='STF',level=4,toLevel=4,type='IN',formal=false,recipient=true,extra=false,format='DOCX',source='CREATE',separate=false}={}){
 const options:any={user:{id:'maker',position:{code:role,level},unit:{id:'unit',name:'Unit'}},people:[{id:'recipient',name:'Penerima',level:toLevel,title:'Jabatan',position:'STAFF',unitName:'Unit'},{id:'sm',name:'SM Sah',level:2,position:'SM',title:'Senior Manager',signer:true},{id:'dir',name:'Direktur Sah',level:1,position:'DIR',title:'Direktur',signer:true}],banks:[],categories:[],reviewRules:[],reviewerGrants:[],approverGrants:extra?[{approverId:'sm',typeCode:null}]:[]};
 const data:any={letter:{id:'l',source,letter_type_id:'t',type:{code:type},subject:'Contoh',recipient_user_id:recipient?'recipient':'',signer_ids:formal?['sm']:[],mandatory_approver_ids:formal?[separate?'dir':'sm']:[],current_version_id:'v',letter_date:'2026-11-24'},versions:[{id:'v',file_format:format,content_html:'Isi',content_format:'HTML'}],items:[],dispositionContext:{tasks:[]},replyContext:{links:[]}};
 return renderToStaticMarkup(<LetterEditor initialOptions={options} initialData={data} billing={type==='Tag'}/>);
}
it.each([['STAFF',4],['GM',3],['SM',2],['DIR',1]] as const)('same-level %s shows no approval/signature controls', (role,level)=>{const html=render({role,level,toLevel:level,extra:true});expect(html).toContain('Surat ini tidak memerlukan persetujuan atau tanda tangan.');expect(html).not.toContain('Persetujuan Surat');expect(html).not.toContain('Tanda Tangan Dokumen');expect(html).not.toContain('Penyetuju tambahan');});
it('waits for recipient selection and does not invent admin authority',()=>{const html=render({recipient:false,role:'SUPER_ADMIN',level:0});expect(html).toContain('Pilih penerima untuk melihat');expect(html).not.toContain('Persetujuan Surat');expect(html).not.toContain('Tanda Tangan Dokumen');});
it('keeps internal formal approval and signing separate and hides unavailable optional approvers',()=>{const html=render({toLevel:3,formal:true});expect(html).toContain('Persetujuan Surat');expect(html).toContain('Pejabat Penandatangan');expect(html).not.toContain('Penyetuju tambahan');expect(html).not.toContain('Super Admin tidak otomatis');});
it('keeps external and billing requirements, adding optional approvers only when authorized',()=>{const html=render({type:'KRE',extra:true});expect(html).toContain('Penyetuju surat');expect(html).toContain('Surat eksternal memerlukan satu tanda tangan');const bill=render({type:'Tag'});expect(bill).toContain('SM pengaju');expect(bill).toContain('Direktur');expect(bill).toContain('Dua tanda tangan berurutan');});
it.each(['PDF','DOCX'])('stores %s imports as source archives without placement or signing controls',format=>{
 const html=render({format,source:'UPLOAD',type:'KRE'});
 expect(html).toContain('arsip sumber');
 expect(html).not.toContain('Pilih Posisi pada Surat');
 expect(html).not.toContain('tempat nomor otomatis');
 expect(html).not.toContain('Cara penandatanganan');
 expect(html).not.toContain('Siapkan area stempel');
});

it('single eligible billing officials appear as names without repeated dropdowns, while multiple eligible external officials remain selectable',()=>{const bill=render({type:'Tag'});expect(bill).toContain('SM Sah');expect(bill).toContain('Direktur Sah');expect(bill).not.toContain('id="signer-0"');expect(bill).not.toContain('id="signer-1"');const external=render({type:'KRE'});expect(external).toContain('Pilih pejabat');expect(external).toContain('Di luar SIADocs — unduh surat');expect(external).not.toContain('TTE tersertifikasi');});

it('retains separately assigned approver and signer on existing drafts',()=>{const html=render({type:'KRE',formal:true,separate:true});expect(html).toContain('Persetujuan Surat');expect(html).toContain('Pejabat Penandatangan');expect(html).toContain('Pejabat Penandatangan');});
