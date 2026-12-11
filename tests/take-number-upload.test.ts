import {beforeEach,describe,expect,it,vi} from 'vitest';

const {upload,download,rpc}=vi.hoisted(()=>({upload:vi.fn(),download:vi.fn(),rpc:vi.fn()}));
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}));
vi.mock('@/server/auth',()=>({requireUser:async()=>({id:'number-owner'})}));
vi.mock('@/lib/supabase/admin',()=>({
 createAdminClient:()=>({rpc,storage:{from:()=>({upload,download})}}),
}));

import {takeOfficialNumber} from '@/server/actions/manual-numbers';

const input={
 type:'IN',subject:'Uji arsip',category:'LAPORAN',date:'2026-12-11',
 sender:'00000000-0000-4000-8000-000000000001',
 recipient:'00000000-0000-4000-8000-000000000002',
 key:'00000000-0000-4000-8000-000000000003',
};
const pdf='%PDF-1.4\nTest';
function archive(contents:string){
 const data=new FormData();
 data.set('source',new File([contents],'surat.pdf'));
 return data;
}
beforeEach(()=>{
 vi.resetAllMocks();
 upload.mockResolvedValue({error:null});
 rpc.mockResolvedValue({data:{id:'number-id'},error:null});
});

describe('required source archive for standalone numbering',()=>{
 it('rejects omitted and invalid files before attempting storage or issuance',async()=>{
  expect(await takeOfficialNumber(input)).toHaveProperty('error');
  expect(await takeOfficialNumber(input,archive('invalid PDF'))).toHaveProperty('error');
  expect(upload).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
 });

 it('does not issue when the upload fails',async()=>{
  upload.mockResolvedValue({error:{}});
  download.mockResolvedValue({error:{},data:null});
  expect(await takeOfficialNumber(input,archive(pdf))).toHaveProperty('error');
  expect(rpc).not.toHaveBeenCalled();
 });

 it('issues only after archiving the source and permits retry with identical bytes',async()=>{
  expect(await takeOfficialNumber(input,archive(pdf))).toEqual({id:'number-id'});
  expect(upload).toHaveBeenCalledBefore(rpc);
  upload.mockResolvedValue({error:{}});
  download.mockResolvedValue({data:new Blob([pdf]),error:null});
  expect(await takeOfficialNumber(input,archive(pdf))).toEqual({id:'number-id'});
  expect(rpc).toHaveBeenCalledTimes(2);
 });
});
