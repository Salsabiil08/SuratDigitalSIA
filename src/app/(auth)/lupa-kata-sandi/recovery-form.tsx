'use client';

import Link from 'next/link';
import {useFormState,useFormStatus} from 'react-dom';
import {ActionNotice} from '@/components/ui/action-notice';
import {Button} from '@/components/ui/button';
import {Field,Input} from '@/components/ui/field';
import {requestPasswordRecovery,submitRecoveryPassword} from '@/server/actions/password-recovery';

function Submit({reset}:{reset:boolean}) {
  const {pending}=useFormStatus();
  return <Button type="submit" isLoading={pending} className="w-full">{reset?'Simpan Kata Sandi':'Kirim Tautan Reset'}</Button>;
}

export function RecoveryForm({reset=false,invalid=false}:{reset?:boolean;invalid?:boolean}) {
  const [state,action]=useFormState(reset?submitRecoveryPassword:requestPasswordRecovery,null);
  const expired=state?.expired;
  const error=state?.error||(!state&&invalid||expired?'Tautan tidak valid atau kedaluwarsa. Minta tautan baru dan buka dengan browser yang sama.':undefined);
  return <main className="min-h-screen grid place-items-center login-animated-bg px-4 py-8">
    <section className="login-card-glass w-full max-w-[440px] rounded-2xl p-6 shadow-2xl text-neutral-900 space-y-4">
      <div className="flex items-center justify-center gap-2">
        <img src="/images/logo.png" alt="" className="h-10 w-auto"/>
        <img src="/images/logo-text.png" alt="SIADocs" className="h-7 w-auto"/>
      </div>
      <h1 className="text-xl font-bold text-center">{reset?'Atur Kata Sandi Baru':'Lupa Kata Sandi'}</h1>
      {error&&<ActionNotice popupOnly eventKey={state}>{error}</ActionNotice>}
      {state?.success?<p role="status" className="text-sm">{reset?'Kata sandi berhasil diperbarui. Masuk dengan kata sandi baru.':'Jika alamat dapat menerima email reset SIADocs, tautan akan dikirim. Periksa folder spam. Jika email tidak tiba, tunggu beberapa menit atau hubungi Super Admin.'}</p>:
      expired?<Link href="/lupa-kata-sandi" className="text-brand-red underline">Minta tautan baru</Link>:
      <form action={action} className="space-y-4">
        {reset?<><Field label="Kata Sandi Baru" htmlFor="new-password"><Input id="new-password" name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128}/></Field>
          <Field label="Konfirmasi Kata Sandi" htmlFor="confirm-password"><Input id="confirm-password" name="confirmPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={128}/></Field></>:
        <Field label="Email Akun" htmlFor="recovery-email"><Input id="recovery-email" name="email" type="email" autoComplete="email" required maxLength={254}/></Field>}
        <Submit reset={reset}/>
      </form>}
      <Link href="/login" className="block text-sm text-brand-red underline">Kembali ke Masuk</Link>
    </section>
  </main>;
}
