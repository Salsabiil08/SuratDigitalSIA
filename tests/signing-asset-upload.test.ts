import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserProfile } from '@/server/auth';

const db=vi.hoisted(()=>({
  upload:vi.fn(), remove:vi.fn(), rpc:vi.fn(),
}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>({storage:{from:()=>db},rpc:db.rpc})}));
vi.mock('@/server/letter-workflow',()=>({ASSET_BUCKET:'private',hashBytes:()=> 'hash'}));

import { saveSigningAsset } from '@/server/signing-assets';

const owner=(code:string)=>({id:code,position:{code},isActive:true,isOfficialSigner:true,isSuperAdmin:false}) as UserProfile;
const png=()=>new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aeskAAAAASUVORK5CYII=','base64')],'ttd.png');

beforeEach(()=>{
  vi.resetAllMocks();
  db.upload.mockResolvedValue({error:null});
  db.remove.mockResolvedValue({error:null});
  db.rpc.mockResolvedValue({error:null});
});

describe('unggah aset tanda tangan pribadi',()=>{
  it('menolak berkas selain PNG sebelum menulis Storage atau metadata',async()=>{
    await expect(saveSigningAsset(owner('DIR'),'SIGNATURE',new File(['JPEG'],'ttd.png'))).rejects.toThrow(/wajib PNG/);
    expect(db.upload).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it.each(['DIR','SM'])('menyimpan aset pada jalur pemilik %s',async(code)=>{
    await saveSigningAsset(owner(code),'SIGNATURE',png());
    const [path]=db.upload.mock.calls[0]!;
    expect(path).toMatch(new RegExp('^'+code+'/master/'));
    expect(db.rpc).toHaveBeenCalledWith('save_official_signing_asset',{p_actor:code,p_path:path,p_hash:'hash',p_kind:'SIGNATURE'});
  });

  it('menghapus hanya objek baru setelah metadata ditolak',async()=>{
    db.rpc.mockResolvedValue({error:{code:'P0001'}});
    await expect(saveSigningAsset(owner('DIR'),'SIGNATURE',png())).rejects.toThrow(/belum dapat disimpan/);
    expect(db.remove).toHaveBeenCalledWith([db.upload.mock.calls[0]![0]]);
  });

  it('menjaga objek jika respons gagal dan commit belum bisa dipastikan',async()=>{
    db.rpc.mockResolvedValue({error:{code:''}});
    await expect(saveSigningAsset(owner('DIR'),'SIGNATURE',png())).rejects.toThrow(/belum dapat dikonfirmasi/);
    expect(db.remove).not.toHaveBeenCalled();
  });
});
