import { randomUUID } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { validateSigningPng } from '@/lib/letter-document';
import { ASSET_BUCKET, hashBytes } from '@/server/letter-workflow';
import type { UserProfile } from '@/server/auth';

export type SigningAssetKind = 'SIGNATURE' | 'STAMP';

export function assertAssetOwner(user: UserProfile) {
  if (!user.isActive || user.isSuperAdmin || !user.isOfficialSigner || !['SM','DIR'].includes(user.position?.code || '')) {
    throw new Error('Akun tidak berwenang menggunakan aset pengesahan.');
  }
}

export async function saveSigningAsset(user: UserProfile, kind: SigningAssetKind, file: File) {
  assertAssetOwner(user);
  await uploadSigningAsset(user,kind,file);
}

export async function uploadCompanyStamp(user:UserProfile,file:File) {
  if(!user.isActive || !user.isSuperAdmin)throw new Error('Akun tidak berwenang mengelola stempel perusahaan.');
  await uploadSigningAsset(user,'COMPANY_STAMP',file);
}

async function uploadSigningAsset(user:UserProfile,kind:SigningAssetKind|'COMPANY_STAMP',file:File) {
  if (!file.size || file.size>512*1024) throw new Error('Ukuran PNG maksimal 512 KB.');
  const bytes=new Uint8Array(await file.arrayBuffer());
  await validateSigningPng(bytes);
  const db=createAdminClient();
  const path=`${user.id}/${kind==='COMPANY_STAMP'?'company':'master'}/${randomUUID()}.png`;
  const bucket=db.storage.from(ASSET_BUCKET);
  const upload=await bucket.upload(path,bytes,{contentType:'image/png',upsert:false});
  if(upload.error) throw new Error('Aset gagal diunggah.');
  const asset={p_actor:user.id,p_path:path,p_hash:hashBytes(bytes)};
  const {error}=kind==='COMPANY_STAMP'
    ? await db.rpc('publish_company_stamp',asset)
    : await db.rpc('save_official_signing_asset',{...asset,p_kind:kind});
  if(error) {
    // Only remove a new object after a definitive database rejection.
    // A transport failure may arrive after the metadata transaction commits.
    if (/^(P0001|(?:22|23|42)[0-9A-Z]{3})$/.test(error.code ?? '')) {
      const removal=await bucket.remove([path]);
      if(removal.error) console.error('Signing asset cleanup failed', {path, code: error.code});
      throw new Error('Aset belum dapat disimpan. Coba lagi atau hubungi pengelola.');
    }
    throw new Error('Penyimpanan belum dapat dikonfirmasi. Muat ulang halaman untuk memeriksa aset sebelum mencoba lagi.');
  }
}

export async function readSigningAsset(user: UserProfile, kind: SigningAssetKind) {
  assertAssetOwner(user);
  const db=createAdminClient();
  const {data,error}=await db.from('official_signing_assets').select('storage_path,file_hash')
    .eq('owner_id',user.id).eq('kind',kind).maybeSingle();
  if(error) throw new Error('Aset pengesahan belum dapat dimuat.');
  if(!data) throw new Error(kind==='SIGNATURE'?'Unggah TTD di Master Pengesahan terlebih dahulu.':'Unggah stempel di Master Pengesahan terlebih dahulu.');
  return downloadSigningAsset(data.storage_path,data.file_hash);
}

export async function downloadSigningAsset(path:string,hash:string) {
  const {data:file,error:downloadError}=await createAdminClient().storage.from(ASSET_BUCKET).download(path);
  if(downloadError||!file) throw new Error('Berkas aset tidak dapat diambil.');
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(hashBytes(bytes)!==hash) throw new Error('Aset pengesahan berubah atau rusak.');
  return bytes;
}

export type SignerReadiness = {id:string;full_name:string;position_name:string;unit_name:string;updated_at:string|null};
export type CompanyStamp = {version:number;is_active:boolean;updated_at:string};

export async function readSigningReadiness(user:UserProfile) {
  if(!user.isActive || !user.isSuperAdmin)throw new Error('Akses ditolak.');
  const db=createAdminClient();
  const [signers, stamps]=await Promise.all([
    db.rpc('read_signing_readiness',{p_actor:user.id}),
    db.from('official_signing_assets').select('version,is_active,updated_at')
      .eq('kind','COMPANY_STAMP').order('version',{ascending:false}),
  ]);
  if(signers.error || stamps.error)throw new Error('Master Pengesahan belum dapat dimuat.');
  return {signers:signers.data as SignerReadiness[],stamps:stamps.data as CompanyStamp[]};
}
