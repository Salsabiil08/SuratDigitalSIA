import {beforeEach,expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({user:vi.fn(),read:vi.fn(),download:vi.fn(),admin:vi.fn(),rpc:vi.fn(),client:vi.fn()}));
vi.mock('@/server/auth',()=>({requireUser:m.user}));
vi.mock('@/server/letter-workflow',()=>({readLetter:m.read,downloadVersion:m.download}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:m.admin}));
vi.mock('@/lib/supabase/server',()=>({createClient:m.client}));
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}));
import {GET} from '../src/app/api/letters/[id]/document/route';
const bytes=new Uint8Array([37,80,68,70,45,102,105,110,97,108]);
let ctx:any;
beforeEach(()=>{vi.resetAllMocks();m.user.mockResolvedValue({id:'receiver'});m.read.mockResolvedValue({id:'l',subject:'Permintaan Pembayaran',current_version_id:'current',official_number:'001',finalized_at:'2026-11-18'});ctx={documentVersionId:'sent-version',fullVersionAccess:false,recipientRole:'PRIMARY',dispatch:{id:'d',version_id:'sent-version',file_hash:'hash'}};m.admin.mockReturnValue({rpc:m.rpc,from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:null,error:null})})})})});m.rpc.mockImplementation((name:string)=>Promise.resolve(name==='get_internal_delivery_context'?{data:ctx,error:null}:{error:null}));m.download.mockResolvedValue({bytes,format:'PDF',version:{id:'sent-version',file_hash:'hash'}});});
it.each(['','?download=1','?areas=1','?blank=1','?version=old'])('pra-kirim tidak membuka API %s atau Storage service-role',async q=>{m.read.mockRejectedValue(new Error('Tidak berwenang'));const res=await GET(new Request('https://example.test/api/letters/l/document'+q),{params:Promise.resolve({id:'l'})});expect(res.status).toBe(403);expect(m.download).not.toHaveBeenCalled();expect(m.admin).not.toHaveBeenCalled();});
it('penerima memperoleh bytes final snapshot persis, READ bukan RECEIVE',async()=>{const res=await GET(new Request('https://example.test/api/letters/l/document?download=1'),{params:Promise.resolve({id:'l'})});expect(res.status).toBe(200);expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);expect(m.download).toHaveBeenCalledWith(expect.objectContaining({current_version_id:'sent-version'}),false);expect(m.rpc).toHaveBeenCalledWith('record_internal_recipient_action',{p_actor:'receiver',p_dispatch:'d',p_action:'READ'});expect(m.rpc.mock.calls.some(c=>c[1]?.p_action==='RECEIVE')).toBe(false);expect(res.headers.get('Cache-Control')).toBe('private, no-store');});
it('salinan blank/versi sebelum pengesahan ditolak untuk penerima saja',async()=>{const res=await GET(new Request('https://example.test/api/letters/l/document?blank=1'),{params:Promise.resolve({id:'l'})});expect(res.status).toBe(403);expect(m.download).not.toHaveBeenCalled();});
it('snapshot/hash berbeda atau pencatatan READ gagal tidak menyajikan dokumen',async()=>{m.download.mockResolvedValue({bytes,format:'PDF',version:{id:'old',file_hash:'old-hash'}});expect((await GET(new Request('https://example.test/api/letters/l/document'),{params:Promise.resolve({id:'l'})})).status).toBe(403);m.download.mockResolvedValue({bytes,format:'PDF',version:{id:'sent-version',file_hash:'hash'}});m.rpc.mockImplementation((name:string)=>Promise.resolve(name==='get_internal_delivery_context'?{data:ctx,error:null}:{error:{message:'Audit gagal'}}));expect((await GET(new Request('https://example.test/api/letters/l/document'),{params:Promise.resolve({id:'l'})})).status).toBe(403);});
it('HEAD tidak dicatat sebagai pembacaan',async()=>{expect((await GET(new Request('https://example.test/api/letters/l/document',{method:'HEAD'}),{params:Promise.resolve({id:'l'})})).status).toBe(200);expect(m.rpc.mock.calls.some(c=>c[0]==='record_internal_recipient_action')).toBe(false);});
it.each([{data:null,error:null},{data:null,error:{message:'Query gagal'}}])('salinan kosong tidak boleh jatuh kembali ke dokumen bertanda tangan (%j)',async result=>{
 ctx.fullVersionAccess=true;ctx.recipientRole=null;
 const q:any={};for(const method of ['from','select','eq','order','limit'])q[method]=vi.fn(()=>q);q.maybeSingle=vi.fn().mockResolvedValue(result);m.client.mockResolvedValue(q);
 const res=await GET(new Request('https://example.test/api/letters/l/document?download=1&blank=1'),{params:Promise.resolve({id:'l'})});
 expect(res.status).toBe(403);expect(m.download).not.toHaveBeenCalled();
});
it('unduhan tanpa TTD memakai versi NUMBERED dan nama perihal surat',async()=>{
 ctx.fullVersionAccess=true;ctx.recipientRole=null;
 const q:any={};for(const method of ['from','select','eq','order','limit'])q[method]=vi.fn(()=>q);q.maybeSingle=vi.fn().mockResolvedValue({data:{id:'unsigned-version'},error:null});m.client.mockResolvedValue(q);
 const res=await GET(new Request('https://example.test/api/letters/l/document?download=1&blank=1'),{params:Promise.resolve({id:'l'})});
 expect(res.status).toBe(200);expect(m.download).toHaveBeenCalledWith(expect.objectContaining({current_version_id:'unsigned-version'}),false);
 expect(res.headers.get('Content-Disposition')).toContain('Permintaan Pembayaran.pdf');
});
