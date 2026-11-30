export interface RegistrationState {error?:string;success?:boolean;message?:string}
export function registrationInput(form:FormData){
 const fullName=String(form.get('fullName')||'').trim(),email=String(form.get('email')||'').trim().toLowerCase();
 const password=String(form.get('password')||''),confirm=String(form.get('confirmPassword')||'');
 const unitId=String(form.get('unitId')||''),positionId=String(form.get('positionId')||'');
 if(fullName.length<2||fullName.length>120)throw new Error('Isi nama lengkap 2 sampai 120 karakter.');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new Error('Isi alamat email yang valid.');
 if(/(?:^|\.)(?:test|invalid|localhost|example)$/.test(email.split('@')[1] || ''))throw new Error('Gunakan alamat email aktif yang bisa menerima konfirmasi. Domain uji tidak dapat digunakan.');
 if(password.length<8||password.length>128)throw new Error('Kata sandi harus 8 sampai 128 karakter.');
 if(password!==confirm)throw new Error('Konfirmasi kata sandi belum sama.');
 if(!unitId||!positionId)throw new Error('Pilih unit kerja dan jabatan yang diajukan.');
 return {fullName,email,password,unitId,positionId};
}

export function registrationError(error:{code?:string; status?:number}):string {
 if(error.status===429||error.code==='over_email_send_rate_limit')return 'Batas pengiriman email sementara tercapai. Tunggu sebelum mencoba lagi.';
 if(error.code==='email_address_invalid')return 'Alamat email ditolak. Gunakan alamat aktif yang dapat menerima konfirmasi.';
 if(error.code==='email_address_not_authorized')return 'Layanan email SIADocs belum mengizinkan alamat ini. Hubungi pengelola.';
 if(error.code==='user_already_exists'||error.code==='email_exists')return 'Alamat ini tidak dapat didaftarkan. Jika sudah memiliki akun, gunakan halaman Masuk.';
 if(error.code==='weak_password')return 'Kata sandi belum memenuhi persyaratan keamanan. Gunakan kata sandi lain.';
 return 'Pendaftaran belum berhasil disimpan. Coba lagi atau hubungi pengelola.';
}
