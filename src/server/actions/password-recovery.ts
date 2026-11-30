'use server';

import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { recoveryCookie, recoveryOrigin, verifyRecoveryProof } from '@/server/recovery-session';

type RecoveryState = {error?:string; success?:boolean; expired?:boolean};

export async function requestPasswordRecovery(_previous:RecoveryState|null, form:FormData):Promise<RecoveryState> {
  const email = String(form.get('email') || '').trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return {error:'Masukkan alamat email yang valid.'};
  try {
    const db = await createClient();
    const {error} = await db.auth.resetPasswordForEmail(email,{redirectTo: recoveryOrigin()+'/lupa-kata-sandi/callback'});
    if(error) console.warn('password_recovery_request_failed',{code:error.code,status:error.status});
  } catch {
    console.warn('password_recovery_service_unavailable');
  }
  // Auth may report SMTP or rate-limit errors only for existing users.
  return {success:true};
}

export async function submitRecoveryPassword(_previous:RecoveryState|null, form:FormData):Promise<RecoveryState> {
  const password=String(form.get('password')||'');
  if(password.length<8||password.length>128)return {error:'Kata sandi baru harus terdiri dari 8–128 karakter.'};
  if(password!==String(form.get('confirmPassword')||''))return {error:'Konfirmasi kata sandi tidak sama.'};
  try {
    const jar=await cookies();
    const proof=jar.get(recoveryCookie)?.value;
    if(!proof)return {expired:true};
    const db=await createClient();
    const {data:{session}}=await db.auth.getSession();
    if(!session||!verifyRecoveryProof(proof,session.access_token))return {expired:true};
    const {error}=await db.auth.updateUser({password});
    if(error?.code==='session_not_found'||error?.status===401)return {expired:true};
    if(error)return {error:error.code==='same_password'?'Gunakan kata sandi yang berbeda dari sebelumnya.':error.code==='weak_password'?'Gunakan kata sandi yang lebih kuat.':'Kata sandi belum berhasil diperbarui. Coba lagi.'};
    jar.delete(recoveryCookie);
    const signedOut=await db.auth.signOut({scope:'local'});
    if(signedOut.error)console.warn('password_recovery_signout_failed',{code:signedOut.error.code});
    return {success:true};
  } catch {
    return {error:'Kata sandi belum dapat diperbarui. Coba lagi.'};
  }
}
