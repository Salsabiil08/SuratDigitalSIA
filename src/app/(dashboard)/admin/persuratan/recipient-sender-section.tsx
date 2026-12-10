import Link from 'next/link';
import { Card } from '@/components/ui/card';

export function RecipientSenderSection() {
  return (
    <Card className="space-y-4 p-4 sm:p-5">
      <p className="text-sm text-neutral-600">
        Berlaku untuk Buat Surat Internal dan Ambil Nomor Internal.
      </p>
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="font-semibold">Kepada</dt>
          <dd className="mt-1 text-neutral-600">Penerima utama dipilih dari pengguna dengan penugasan aktif.</dd>
        </div>
        <div>
          <dt className="font-semibold">Dari</dt>
          <dd className="mt-1 text-neutral-600">Staff menjadi pengirim resmi untuk surat kepada Senior Manager di unit sendiri. Untuk Direktur Utama, pengirim resmi adalah General Manager. Untuk General Manager dan Senior Manager lintas unit, pengirim resmi adalah Senior Manager dari unit asal. Jika pengirim resmi berbeda dari pembuat, pengirim resmi memberikan persetujuan.</dd>
        </div>
      </dl>
      <p className="border-t pt-4 text-sm text-neutral-600">
        Lihat identitas dan status akun di <Link className="font-semibold text-brand-red underline" href="/admin/pengguna">Akun Pengguna</Link>.
        {' '}Kelola jabatan dan unit kerja di <Link className="font-semibold text-brand-red underline" href="/admin/organisasi">Master Organisasi</Link>.
      </p>
    </Card>
  );
}
