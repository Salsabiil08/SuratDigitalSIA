import {beforeEach,expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({auth:vi.fn(),client:vi.fn(),rpc:vi.fn(),from:vi.fn(),select:vi.fn(),eq:vi.fn(),single:vi.fn(),admin:vi.fn(),mutation:vi.fn(),revalidate:vi.fn()}));
vi.mock('@/server/auth',()=>({requireUser:m.auth}));vi.mock('@/lib/supabase/server',()=>({createClient:m.client}));vi.mock('@/lib/supabase/admin',()=>({createAdminClient:m.admin}));vi.mock('@/server/letter-workflow',()=>({peopleOptions:vi.fn()}));vi.mock('next/cache',()=>({revalidatePath:m.revalidate}));
import {readDispositionLetterContext,readDispositionDraftSeed} from '../src/server/disposition-integration';
import {createDispositionAction,updateDispositionAction,updateDispositionStatusAction,getDispositionsAction} from '../src/server/actions/dispositions';
beforeEach(()=>{vi.resetAllMocks();m.auth.mockResolvedValue({id:'session-actor'});const db={rpc:m.rpc,from:m.from,select:m.select,eq:m.eq,single:m.single};m.client.mockReturnValue(db);m.from.mockReturnValue(db);m.select.mockReturnValue(db);m.eq.mockReturnValue(db);m.admin.mockReturnValue({rpc:m.mutation});m.mutation.mockResolvedValue({data:'task-id',error:null});m.rpc.mockResolvedValue({data:{canCreate:false,tasks:[],links:[]},error:null});m.single.mockResolvedValue({data:{id:'task',recipient_id:'session-actor',giver_id:'giver',subject:'Arahan',status:'IN_PROGRESS',source_dispatch_id:'dispatch'},error:null});});
it('konteks detail memakai sesi/RLS tanpa aktor browser atau admin',async()=>{expect((await readDispositionLetterContext('source')).canCreate).toBe(false);expect(m.rpc).toHaveBeenCalledWith('get_disposition_letter_context',{p_letter:'source'});expect(m.admin).not.toHaveBeenCalled();});
it('query gagal bukan konteks kosong sukses',async()=>{m.rpc.mockResolvedValue({data:null,error:{message:'DB'}});await expect(readDispositionLetterContext('source')).rejects.toThrow(/belum dapat/);});
it('seed editor hanya pelaksana, memakai pemberi sebagai penerima surat hasil',async()=>{expect(await readDispositionDraftSeed('task')).toMatchObject({recipientId:'giver',dispositionId:'task'});m.single.mockResolvedValue({data:{recipient_id:'other',status:'IN_PROGRESS'},error:null});await expect(readDispositionDraftSeed('task')).rejects.toThrow(/pelaksana/);});
it('tanpa Auth tidak mengakses database/mutasi',async()=>{m.auth.mockRejectedValue(new Error('Masuk dahulu'));await expect(readDispositionLetterContext('x')).rejects.toThrow();expect((await createDispositionAction({recipientId:'r',subject:'s',instruction:'i',priority:'NORMAL',requiresLetter:false})).success).toBe(false);expect(m.client).not.toHaveBeenCalled();expect(m.admin).not.toHaveBeenCalled();});
it('buat, edit, dan transisi memakai aktor sesi serta RPC disposisi yang sama',async()=>{const data={recipientId:'r',letterId:'source',subject:'s',instruction:'i',priority:'NORMAL' as const,requiresLetter:false,operationKey:'key'};expect(await createDispositionAction(data)).toEqual({success:true,dispositionId:'task-id'});expect(m.mutation).toHaveBeenCalledWith('disposition_workflow',{p_actor:'session-actor',p_action:'CREATE',p_data:data});await updateDispositionAction({dispositionId:'task',revision:3,recipientId:'r',subject:'s2',instruction:'i2',priority:'IMPORTANT',requiresLetter:true,operationKey:'edit-key'});expect(m.mutation).toHaveBeenLastCalledWith('disposition_workflow',{p_actor:'session-actor',p_action:'EDIT',p_id:'task',p_revision:3,p_data:{operationKey:'edit-key',recipientId:'r',subject:'s2',instruction:'i2',priority:'IMPORTANT',dueDate:null,requiresLetter:true}});await updateDispositionStatusAction({dispositionId:'task',revision:3,action:'SUBMIT',note:'Hasil',operationKey:'intent',attachmentIds:['file']});expect(m.mutation).toHaveBeenLastCalledWith('disposition_workflow',{p_actor:'session-actor',p_action:'SUBMIT',p_id:'task',p_revision:3,p_data:{note:'Hasil',operationKey:'intent',attachmentIds:['file']}});});
it('gagal RPC tidak dilaporkan sukses atau mengubah cache',async()=>{m.mutation.mockResolvedValue({error:{message:'Transaksi dibatalkan'}});expect((await updateDispositionStatusAction({dispositionId:'task',revision:0,action:'ACCEPT',operationKey:'key'})).success).toBe(false);expect(m.revalidate).not.toHaveBeenCalled();});

import {peopleOptions} from '@/server/letter-workflow';

it.each([{role:'DIR',level:4},{role:'SM',level:3},{role:'GM',level:2},{role:'STF',level:1},{role:'ADMIN',level:0}])('memetakan disposisi keluar, hak review dan riwayat permintaan untuk $role',async({role,level})=>{
 const userId='actor';
 m.auth.mockResolvedValue({id:userId,position:{level,code:role}});
 vi.mocked(peopleOptions).mockResolvedValue({people:[]} as any);
 const closed=(id:string,decision:string,giver:string,recipient:string)=>({id,giver_id:giver,recipient_id:recipient,requester_id:recipient,request_decision:decision,status:'DONE',recipient:{full_name:'Pemohon'},letter:{official_number:'123',recipient_user_id:giver,officialRecipient:{full_name:'Pemberi'}},subject:id});
 const rows=level>1?[closed('approved','APPROVED',userId,'staff'),closed('rejected','REJECTED',userId,'staff'),{id:'review',giver_id:userId,recipient_id:'staff',status:'IN_REVIEW'},{id:'archive',giver_id:userId,recipient_id:'staff',status:'IN_REVIEW',archived_reason:'Arsip'}]:level===1?[closed('requested','APPROVED','manager',userId),{id:'monitor',giver_id:'manager',recipient_id:'other',requester_id:userId,request_decision:'FOLLOW_UP',status:'IN_REVIEW'}]:[];
 m.mutation.mockResolvedValue({data:[],error:null});
 m.rpc.mockResolvedValue({data:[],error:null});
 m.from.mockImplementation((table:string)=>({select:()=>({or:()=>({order:async()=>({data:rows,error:null})}),order:async()=>({data:[],error:null})})}));
 const result=await getDispositionsAction();
 expect(result.success).toBe(true);
 expect(result.data.outbox.map(row=>row.id)).toEqual(level>1?['approved','rejected','review','archive']:[]);
 expect(result.data.outbox.filter(row=>row.canReview).map(row=>row.id)).toEqual(level>1?['review']:[]);
 expect(result.data.monitoring?.map(row=>row.id)).toEqual(level===1?['requested','monitor']:[]);
 expect(result.data.monitoring?.some(row=>row.canReview)).toBe(false);
 if(level>1)expect(result.data.outbox[0]?.recipientName).toBe('Pemohon');
});
