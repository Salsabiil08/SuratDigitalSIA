import {it,expect} from 'vitest';
import {letterNextStep} from '../src/domain/letter-next-step';
import {higherReviewer} from '../src/domain/reviewer-hierarchy';
const actor={creator:true,review:false,approval:false,signing:false,sent:false,recipient:false,received:false};
const letter={status:'DRAFT',required_signature_count:1,signature_mode:'IN_APP'};
it('staff can only select higher positions; GM cannot select staff or peer GM; DIR cannot self-review',()=>{
 expect([1,2,3,4].filter(x=>higherReviewer(1,x))).toEqual([2,3,4]);expect([1,2,3,4].filter(x=>higherReviewer(2,x))).toEqual([3,4]);expect(higherReviewer(4,4)).toBe(false);expect(higherReviewer(0,4)).toBe(false);
});
it('guides the current actor without treating number, signature, finality and delivery as one state',()=>{
 expect(letterNextStep(letter,actor).target).toBe('preview');
 expect(letterNextStep({...letter,status:'IN_REVIEW'},actor).title).toBe('Menunggu persetujuan');
 expect(letterNextStep({...letter,status:'READY_TO_ISSUE'},actor).target).toBe('number');
 expect(letterNextStep({...letter,status:'NUMBERED',signature_status:'WAITING'},actor).target).toBeUndefined();
 expect(letterNextStep({...letter,status:'NUMBERED'}, {...actor,creator:false,signing:true}).target).toBe('signing');
 expect(letterNextStep({...letter,status:'NUMBERED',signature_status:'UPLOADED'},actor).target).toBe('finalize');
 expect(letterNextStep({...letter,status:'NUMBERED',finalized_at:'now'},actor).target).toBe('delivery');
 expect(letterNextStep(letter,{...actor,creator:false,sent:true,recipient:true}).title).toBe('Konfirmasi penerimaan');
});

const r05Internal={...letter,status:'NUMBERED',required_signature_count:0,official_sender_id:'sender',finalized_at:'now',type:{category:'INTERNAL'}};
it('guides only the authorized official sender to send an internal final document',()=>{
 expect(letterNextStep(r05Internal,{...actor,canDispatch:false}).target).toBeUndefined();
 expect(letterNextStep(r05Internal,{...actor,creator:false,canDispatch:true,officialSender:true}).target).toBe('delivery');
 expect(letterNextStep(r05Internal,{...actor,creator:false,canDispatch:false}).title).toBe('Dokumen final, belum dikirim');
});
it('distinguishes official sender draft access from authorization to approve',()=>{
 expect(letterNextStep({...r05Internal,status:'DRAFT',finalized_at:null},{...actor,creator:false,officialSender:true}).title).toBe('Menunggu pengajuan pembuat');
 expect(letterNextStep({...r05Internal,status:'IN_REVIEW',finalized_at:null},{...actor,creator:false,officialSender:true,approval:true}).title).toBe('Berikan persetujuan');
 expect(letterNextStep({...r05Internal,status:'REVISION_REQUESTED',finalized_at:null},actor).title).toBe('Perbaiki dan ajukan kembali');
});
it('does not confuse imported numbering with combined signing or completed dispatch',()=>{
 const imported={...letter,official_sender_id:'sender',number_only_import:true,status:'IN_REVIEW'};
 expect(letterNextStep(imported,{...actor,creator:false,approval:true}).title).toBe('Berikan persetujuan');
 expect(letterNextStep({...imported,status:'NUMBERED'},actor).title).toBe('Nomor resmi tersedia');
});
it('shows PDF retry only to actors with the existing visible retry action',()=>{
 const numbered={...letter,official_sender_id:'sender',status:'NUMBERED'};
 expect(letterNextStep(numbered,{...actor,creator:false,canRetryOutput:false}).target).toBeUndefined();
 expect(letterNextStep(numbered,{...actor,canRetryOutput:true}).target).toBe('signing');
});
it('distinguishes a primary recipient confirming receipt from read-only delivery viewers',()=>{
 expect(letterNextStep(r05Internal,{...actor,creator:false,sent:true,recipient:true}).title).toBe('Konfirmasi penerimaan');
 expect(letterNextStep(r05Internal,{...actor,creator:false,sent:true,recipient:false}).title).toBe('Surat sudah dikirim');
});
