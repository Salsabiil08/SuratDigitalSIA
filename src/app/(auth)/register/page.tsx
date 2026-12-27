'use client';

import * as React from 'react';
import Link from 'next/link';
import { useFormState, useFormStatus } from 'react-dom';
import { registerAction } from '@/server/actions/auth';
import { Button } from '@/components/ui/button';

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="primary"
      size="sm"
      className="w-full mt-1.5 font-bold shadow-md h-9 sm:h-10 text-xs sm:text-sm"
      isLoading={pending}
    >
      Daftar Akun &amp; Masuk
    </Button>
  );
}

export default function RegisterPage() {
  const [state, formAction] = useFormState(registerAction, null);

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center p-3 sm:p-5 login-animated-bg font-sans relative overflow-x-hidden overflow-y-auto">
      <div
        className="w-[360px] h-[360px] sm:w-[480px] sm:h-[480px] rounded-full bg-[#1A2838] opacity-30 blur-[100px] pointer-events-none absolute -top-16 -left-16 animate-ambient-orb-1"
        aria-hidden="true"
      />
      <div
        className="w-[400px] h-[400px] sm:w-[500px] sm:h-[500px] rounded-full bg-[#B30B0B] opacity-22 blur-[130px] pointer-events-none absolute -bottom-16 -right-16 animate-ambient-orb-2"
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-[405px] sm:max-w-[420px] flex flex-col items-center py-2 sm:py-4">
        <div className="flex flex-col items-center mb-3 sm:mb-4 text-center">
          <div className="animate-logo-float flex items-center justify-center gap-2.5 transition-transform duration-200 hover:scale-105 cursor-pointer">
            <img
              src="/images/logo.png"
              alt="SIADocs Logo"
              className="h-10 sm:h-11 w-auto object-contain drop-shadow-[0_4px_16px_rgba(230,35,20,0.4)] shrink-0"
            />
            <img
              src="/images/logo-text.png"
              alt="SIADocs"
              className="h-6 sm:h-7 w-auto object-contain drop-shadow-sm shrink-0"
            />
          </div>
          <p className="text-[11px] text-neutral-300/85 mt-1 font-medium tracking-wide">
            Sistem Persuratan Digital &amp; Penomoran Resmi
          </p>
        </div>

        <div className="w-full login-card-glass p-5 sm:p-6 rounded-2xl border border-neutral-200/80 shadow-2xl text-neutral-900">
          <div className="mb-3.5 text-center">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-neutral-900 m-0">
              Daftar Akun Baru
            </h1>
            <p className="text-[11px] text-neutral-500 mt-0.5 m-0">
              Lengkapi data berikut untuk membuat akun kerja Anda
            </p>
          </div>

          {state?.error && (
            <div className="mb-3 p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg font-medium">
              {state.error}
            </div>
          )}

          <form action={formAction} className="flex flex-col gap-2.5 sm:gap-3">
            <div>
              <label htmlFor="reg-name" className="text-xs font-semibold text-neutral-700 block mb-1">
                Nama lengkap <span className="text-red-500">*</span>
              </label>
              <input
                id="reg-name"
                name="fullName"
                placeholder="Contoh: Rian Firmansyah"
                required
                className="w-full min-h-[36px] sm:min-h-[38px] px-3 py-1 text-xs bg-neutral-50 border border-[#C9C9C3] rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-red/20 focus:border-brand-red focus:bg-white text-neutral-900 transition-colors"
              />
            </div>

            <div>
              <label htmlFor="reg-email" className="text-xs font-semibold text-neutral-700 block mb-1">
                Alamat email kantor <span className="text-red-500">*</span>
              </label>
              <input
                id="reg-email"
                name="email"
                type="email"
                placeholder="nama@sia.co.id"
                required
                className="w-full min-h-[36px] sm:min-h-[38px] px-3 py-1 text-xs bg-neutral-50 border border-[#C9C9C3] rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-red/20 focus:border-brand-red focus:bg-white text-neutral-900 transition-colors"
              />
            </div>

            <div>
              <label htmlFor="reg-password" className="text-xs font-semibold text-neutral-700 block mb-1">
                Kata sandi (minimal 6 karakter) <span className="text-red-500">*</span>
              </label>
              <input
                id="reg-password"
                name="password"
                type="password"
                placeholder="••••••••"
                required
                className="w-full min-h-[36px] sm:min-h-[38px] px-3 py-1 text-xs bg-neutral-50 border border-[#C9C9C3] rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-red/20 focus:border-brand-red focus:bg-white text-neutral-900 transition-colors"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="reg-unit" className="text-xs font-semibold text-neutral-700 block mb-1">
                  Unit kerja <span className="text-red-500">*</span>
                </label>
                <select
                  id="reg-unit"
                  name="unitCode"
                  required
                  defaultValue="ACH"
                  className="w-full min-h-[36px] sm:min-h-[38px] px-2.5 py-1 text-xs bg-neutral-50 border border-[#C9C9C3] rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-red/20 focus:border-brand-red focus:bg-white text-neutral-900 transition-colors"
                >
                  <option value="ACH">Accounting (ACH)</option>
                  <option value="FIN">Finance (FIN)</option>
                  <option value="RPT">Reporting (RPT)</option>
                  <option value="HRD">Human Resources (HRD)</option>
                  <option value="OPR">Operasional (OPR)</option>
                  <option value="DIR">Direksi (DIR)</option>
                </select>
              </div>

              <div>
                <label htmlFor="reg-pos" className="text-xs font-semibold text-neutral-700 block mb-1">
                  Jabatan <span className="text-red-500">*</span>
                </label>
                <select
                  id="reg-pos"
                  name="positionCode"
                  required
                  defaultValue="STF"
                  className="w-full min-h-[36px] sm:min-h-[38px] px-2.5 py-1 text-xs bg-neutral-50 border border-[#C9C9C3] rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-red/20 focus:border-brand-red focus:bg-white text-neutral-900 transition-colors"
                >
                  <option value="STF">Staff / PIC</option>
                  <option value="GM">GM / Kepala Unit</option>
                  <option value="SM">Senior Manager</option>
                  <option value="DIR">Direktur Utama</option>
                </select>
              </div>
            </div>

            <SubmitButton />

            <div className="text-[11px] text-neutral-600 text-center pt-2 border-t border-[#EEEEEA]">
              Sudah memiliki akun?{' '}
              <Link href="/login" className="font-bold text-brand-red hover:underline">
                Masuk di sini &rarr;
              </Link>
            </div>
          </form>
        </div>

        <div className="mt-2.5 text-center text-[10px] text-neutral-400/80 font-medium tracking-wide">
          PT Semen Indonesia (Persero) Tbk.
        </div>
      </div>

      <div
        className="fixed bottom-0 left-0 right-0 h-1 bg-gradient-to-r from-[#B30B0B] via-[#E62314] to-[#F26A0F] z-20 pointer-events-none"
        aria-hidden="true"
      />
    </div>
  );
}
