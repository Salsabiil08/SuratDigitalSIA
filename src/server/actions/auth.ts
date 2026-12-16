'use server';
import { hasOrganizationSuffix } from '@/domain/person-identity';
import { createClient } from '@/lib/supabase/server';
import { clearLocalSession, getCurrentUser, requireUser } from '@/server/auth';
import {registrationInput,registrationError,type RegistrationState} from '@/domain/registration';
import {registrationOptions,hasPendingRegistration} from '@/server/registration';
import { notificationEntryHref, notificationId } from '@/domain/notification-links';
import { revokePushDevice } from '@/server/notification-push';
import { redirect } from 'next/navigation';

export async function loginAction(_prev: { error?: string } | null, form: FormData) {
  const email = String(form.get('email') || '').trim();
  const password = String(form.get('password') || '');
  if (!email || !password) return { error: 'Email dan kata sandi wajib diisi.' };
  try { await revokePushDevice(); }
  catch { return { error: 'Perangkat belum dapat dilepas dari akun sebelumnya. Coba kembali.' }; }
  let authenticatedId: string | undefined;
  try {
    const { data, error } = await (await createClient()).auth.signInWithPassword({ email, password });
    if(error&&(error.name==='AuthRetryableFetchError'||error.status===0||(error.status||0)>=500))return {error:'Layanan login belum dapat dihubungi. Coba kembali.'};
    authenticatedId = !error ? data.user?.id : undefined;
  } catch { return { error: 'Layanan login belum dapat dihubungi. Coba kembali.' }; }
  if (!authenticatedId) return { error: 'Email atau kata sandi tidak sesuai.' };
  await clearLocalSession();
  if (!await getCurrentUser()) {
    const db = await createClient();
    const {readRegistrationOutcome}=await import('@/server/registration');
    const status=await readRegistrationOutcome(authenticatedId);
    await db.auth.signOut({scope:'local'});
    return {error:status==='REJECTED' ? 'Pendaftaran Anda ditolak. Hubungi Super Admin jika perlu penjelasan.'
      : status==='PENDING' ? 'Pendaftaran Anda menunggu pemeriksaan dan aktivasi oleh Super Admin.'
      : 'Profil belum aktif. Hubungi pengelola akun perusahaan.'};
  }
  const target = notificationId(form.get('notificationId'));
  redirect(target ? notificationEntryHref(target) : '/');
}

export async function registerAction(_prev: RegistrationState | null, form: FormData):Promise<RegistrationState> {
 try{
  if(await getCurrentUser())return {error:'Keluar dari akun terlebih dahulu untuk mendaftarkan pengguna baru.'};
  const input=registrationInput(form),options=await registrationOptions();
  if(options.error)return {error:options.error};
  if(!options.units.some(u=>u.id===input.unitId)||!options.positions.some(p=>p.id===input.positionId))return {error:'Unit atau jabatan sudah tidak aktif. Muat ulang formulir.'};
  if(hasOrganizationSuffix(input.fullName,options.positions,options.units))return {error:'Isi nama lengkap tanpa jabatan atau unit kerja.'};
  const db=await createClient();
  const {data,error}=await db.auth.signUp({email:input.email,password:input.password,options:{data:{full_name:input.fullName,siadocs_registration:true,requested_unit_id:input.unitId,requested_position_id:input.positionId}}});
  if(error){
   console.warn('registration_signup_failed',{code:error.code,status:error.status});
   return {error:registrationError(error)};
  }
  if(data.session){
   const signedOut=await db.auth.signOut({scope:'local'});
   if(signedOut.error)return {error:'Permintaan mungkin sudah tercatat. Tutup sesi dan hubungi pengelola untuk memeriksa aktivasi.'};
  }
  if(!data.user)return {error:'Pendaftaran belum dapat dikonfirmasi. Hubungi pengelola sebelum mencoba lagi.'};
  if(data.user.identities?.length===0)return {error:registrationError({code:'user_already_exists'})};
  if(!await hasPendingRegistration(data.user.id)){
   console.error('registration_pending_record_unconfirmed');
   return {error:'Permintaan belum dapat dikonfirmasi. Hubungi pengelola sebelum mencoba lagi.'};
  }
  return {success:true,message:'Pendaftaran tersimpan dan menunggu aktivasi oleh Super Admin. Jika Anda menerima email konfirmasi, buka tautannya sebelum masuk.'};
 }catch(e){return {error:e instanceof Error&&/nama lengkap|alamat email|Kata sandi|Konfirmasi|Pilih unit/.test(e.message)?e.message:'Layanan pendaftaran belum dapat dihubungi. Coba kembali.'};}
}

export async function logoutAction() {
  await revokePushDevice();
  await (await createClient()).auth.signOut();
  await clearLocalSession();
  redirect('/login');
}

export interface UserRoleInfo {
  id: string;
  name: string;
  email: string;
  positionCode: string;
  positionLevel: number;
  unitCode: string;
  isSuperAdmin: boolean;
  isOfficialSigner: boolean;
  canCreateBilling: boolean;
  canApplySignature: boolean;
  canSignQueue: boolean;
  canReceiveDisposition: boolean;
  canCreateDisposition: boolean;
}

/**
 * Mengambil informasi peran dan izin akses menu pengguna saat ini.
 * Disesuaikan dengan matriks wewenang:
 * - Surat Pengantar Tagihan: Finance, GM, Dirut, SM
 * - Ajukan Pengesahan: seluruh staff, seluruh GM, dan SM (Dirut tidak)
 * - Antrean Pengesahan: hanya Dirut dan SM yang menandatangani
 * - Disposisi Masuk: semua user kecuali Dirut
 * - Disposisi Keluar: semua user kecuali staff
 */
export async function getCurrentUserRoleAction(): Promise<UserRoleInfo> {
  const user = await requireUser();
  const posCode = user.position?.code || '';
  const posLevel = user.position?.level ?? 0;
  const unitCode = user.unit?.code || '';
  const isSuperAdmin = !!user?.isSuperAdmin;

  // Surat Pengantar Tagihan mengikuti unit pengaju yang ditetapkan perusahaan.
  const { data: billingType } = await (await createClient()).from('letter_types').select('creator_unit_id').eq('category','BILLING').eq('is_active',true).maybeSingle();
  const canCreateBilling = !!user?.unit?.id && user.unit.id === billingType?.creator_unit_id;

  // Ajukan Pengesahan: seluruh staff, seluruh GM, dan SM (Dirut level paling atas tidak mengajukan)
  const canApplySignature = posLevel > 0 && posCode !== 'DIR';

  // Antrean Pengesahan: hanya Dirut dan SM yang menandatangani
  const canSignQueue = user.isOfficialSigner && (posCode === 'DIR' || posCode === 'SM');

  // Disposisi Masuk: semua user KECUALI Dirut (karena levelnya diatas)
  const canReceiveDisposition = posLevel > 0 && posCode !== 'DIR';

  // Disposisi Keluar: semua user KECUALI staff (karena level bawah)
  const canCreateDisposition = posLevel > 1 && posCode !== 'STF';

  return {
    id: user.id,
    name: user.fullName,
    email: user?.email || '',
    positionCode: posCode,
    positionLevel: posLevel,
    unitCode,
    isSuperAdmin,
    isOfficialSigner: !!user?.isOfficialSigner,
    canCreateBilling,
    canApplySignature,
    canSignQueue,
    canReceiveDisposition,
    canCreateDisposition,
  };
}
