import { getCurrentUser } from '@/server/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { assertAssetOwner, downloadSigningAsset, readSigningAsset } from '@/server/signing-assets';

export async function GET(request:Request) {
  const user=await getCurrentUser();
  if(!user?.isActive)return new Response(null,{status:403});
  const version=new URL(request.url).searchParams.get('stempel');
  try {
    let bytes:Uint8Array;
    if(version!==null){
      if(!user.isSuperAdmin)return new Response(null,{status:403});
      if(!/^\d{1,9}$/.test(version))return new Response(null,{status:404});
      const {data,error}=await createAdminClient().from('official_signing_assets')
        .select('storage_path,file_hash').eq('kind','COMPANY_STAMP').eq('version',Number(version)).maybeSingle();
      if(error||!data)return new Response(null,{status:404});
      bytes=await downloadSigningAsset(data.storage_path,data.file_hash);
    } else {
      try { assertAssetOwner(user); } catch { return new Response(null,{status:403}); }
      bytes=await readSigningAsset(user,'SIGNATURE');
    }
    return new Response(new Uint8Array(bytes),{headers:{
      'Content-Type':'image/png','Content-Disposition':'inline','Cache-Control':'private, no-store',
      'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin',
    }});
  } catch {
    return new Response(null,{status:404});
  }
}
