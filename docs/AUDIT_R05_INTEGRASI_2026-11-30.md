# Audit integrasi dan UAT SIADocs R.05 — 30 November 2026 (WIB)

**Keputusan: deployment produksi ditahan.** Baseline produksi Vercel `2e845af` berstatus READY. UAT memakai data nyata Supabase E-Surat-sig dan enam akun yang sudah aktif. Uji lokal memakai PostgreSQL terisolasi. Operasi yang hanya ditelusuri dari kode, atau baru dibuka di browser, belum dihitung lulus.

| Role | Menu/Fitur | Integrasi Supabase | Hasil UAT | Temuan | Perbaikan | Status Akhir |
| --- | --- | --- | --- | --- | --- | --- |
| Pengunjung dan 6 akun | Masuk `/login` | Supabase Auth dan profil aktif | Enam akun berhasil login dan masuk dashboard masing-masing | — | — | LULUS |
| Pengunjung | Bantuan akses di `/login` | Tautan lama tanpa aksi Auth | Tombol lama beralamat `#`, kotak Ingat saya tidak dibaca server | Dua kontrol tanpa fungsi | Petunjuk bantuan Super Admin menggantikan tautan mati; hapus kotak tanpa efek. Perlu uji browser versi perbaikan | GAGAL |
| Pengunjung | Daftar `/register` | Auth sign-up, data permintaan dan opsi organisasi | Pendaftaran dan aktivasi akun baru belum dilakukan | — | — | BELUM TERUJI |
| Super Admin | Dashboard `/` | Agregat register, status surat, master dan audit semua unit | Empat grafik tampil desktop/HP. KPI 30 nomor, 22 aktif, 8 batal cocok dengan hitungan Supabase sebelum UAT. Filter batal, jenis dan periode kosong serta reset teruji | Tooltip dan semua kombinasi filter belum diuji | — | BELUM TERUJI |
| Super Admin | Riwayat Surat `/register-nomor` | RPC riwayat admin, sumber nomor dan cadangan impor | Register memuat data; status surat uji diverifikasi lewat database dan ekspor. Semua kombinasi filter/pagination belum dijalankan | — | — | BELUM TERUJI |
| Super Admin | Ekspor Excel `/api/register-nomor` | RPC riwayat admin, unduh XLSX | XLSX aktual terbaca, tiga sheet, header beku, autofilter dan urutan baris. Sebelum UAT 19/5/6, sesudah 20/5/6. Nomor uji muncul sebagai Batal | — | — | LULUS |
| Super Admin | Master Organisasi `/admin/organisasi` | Unit, jabatan, penugasan | Struktur dibaca di UI dan dicocokkan dengan data aktif. Siklus perubahan belum diuji | FIN memiliki SM dan Staff tanpa GM. RPT tanpa penugasan aktif | Tidak mengubah struktur resmi | GAGAL |
| Super Admin | Master Kop `/admin/master-surat`, `/api/admin/kop/[id]` | Versi DOCX dan Storage | Ketiga unduhan mengembalikan dokumen aktual. Unggah, aktivasi, riwayat dan dampak transaksi belum diuji | Aktivasi aset dummy berdampak pada surat lain | — | BELUM TERUJI |
| Super Admin | Master Bank `/admin/master-surat` | Master bank | Siklus tambah, edit, nonaktifkan belum diuji | — | — | BELUM TERUJI |
| Super Admin | Jenis & Seri `/admin/seri` | Jenis surat, pola seri | Tiga jenis dan enam seri tampil. Contoh semua pola belum dicocokkan | — | — | BELUM TERUJI |
| Super Admin | Master Pengesahan dan stempel `/master-pengesahan`, `/api/master-pengesahan` | Metadata TTD dan versi stempel privat | Larangan unduh TTD pribadi sudah diuji terpisah. Unggah/ganti/riwayat stempel belum diuji | Stempel aktif berlaku global | — | BELUM TERUJI |
| Super Admin | Unduh aset TTD pribadi | Otorisasi pemilik pada API | Permintaan Super Admin ke endpoint aset pribadi ditolak 403 | — | — | LULUS |
| Super Admin | Akun Pengguna `/admin/pengguna` | Auth/profil dan penugasan | Daftar terisi. Aktivasi/nonaktivasi belum dilakukan | Enam akun yang digunakan telah aktif sebelum audit | — | BELUM TERUJI |
| Super Admin | Riwayat Aktivitas `/admin/log` | Audit log | Tabel produksi berisi 50 baris. Filter dan rekonsiliasi UI untuk seluruh peristiwa belum diuji | — | — | BELUM TERUJI |
| Semua role | Profil `/profil` | Profil, penugasan, penggantian kata sandi Auth | Profil admin tampil. Penggantian kata sandi, logout dan login ulang belum diuji | — | — | BELUM TERUJI |
| Direktur, SM, GM, Staff | Dashboard `/` | Data berbasis sesi | Dashboard pribadi muncul pada lima akun bisnis. Aksi, KPI dan perubahan lintas akun belum diverifikasi menyeluruh | — | — | BELUM TERUJI |
| Role bisnis | Surat Saya `/surat` | Daftar surat sesuai sesi | Penyegaran daftar lintas akun belum diuji pada versi baru | Salinan lokal tidak mengikuti hasil fetch server berikutnya | Pakai data server terbaru dan ikut penyegaran berkala | GAGAL |
| Staff Accounting | Buat Surat internal sesama level `/surat/buat`, `/api/letters/draft` | Draf, From, pengajuan, versi | Rina → Doni, From Rina, draf tersimpan. Finalisasi berhasil tanpa approval dan tanpa TTD | ID kontrol otomatis tidak terpasang pada tampilan kandidat tunggal | Hubungkan label From ke elemen hasil | LULUS |
| Staff Accounting dan GM | Internal lintas level, revisi, kirim ulang, penolakan `/persetujuan`, `/surat/[id]/edit` | From/To, antrean, revisi dan audit | Rina → Siti, From dan penyetuju Ahmad. Ahmad minta revisi, Rina edit/ajukan ulang, Ahmad menolak. Nomor tetap kosong dan audit REJECT tersimpan | Alur keputusan Setujui belum diuji di produksi untuk kasus ini | — | LULUS |
| Staff Finance dan Reporting | Pilihan To dan From `/surat/buat`, `/surat/ambil-nomor` | Master penugasan aktif | Doni dapat memilih seluruh empat jenjang calon To. To SM menampilkan alasan From belum tersedia di kedua formulir. Staff Reporting belum dapat diuji | Tidak tersedia GM Finance aktif atau akun Reporting aktif | Master resmi dipertahankan | GAGAL |
| GM, SM dan Direktur | Sinkronisasi antrean `/persetujuan`, redirect `/pemeriksaan`, antrean `/pengesahan` | Langkah approval dan pengesahan | Antrean Ahmad berisi surat uji. Sinkronisasi tab yang terus terbuka belum diuji pada versi perbaikan | Hasil refresh sebelumnya tidak memperbarui state antrean. Indeks juga bisa menunjuk surat berbeda setelah daftar bergeser | Sinkronkan data dan gunakan ID langkah untuk pilihan/keputusan | GAGAL |
| Role bisnis | Ambil Nomor/impor `/surat/ambil-nomor`, `/surat/[id]/terbitkan` | Reservasi, validasi unggahan dan Storage | Form dan kandidat From diuji. Penerbitan, unggah pengganti bernomor serta artefak impor belum diuji | — | — | BELUM TERUJI |
| Staff, SM, Direktur | Surat Eksternal, pengesahan tunggal `/api/letters/[id]/sign` | Approval dan aset TTD privat | Penyelesaian transaksi belum diuji | Endpoint aset pribadi SM/Direktur mengembalikan 404 dalam sesi mereka. Tidak memasang aset dummy pada pejabat aktif | — | BELUM TERUJI |
| Finance, SM, Direktur | Tagihan `/tagihan/buat`, lampiran surat `/api/letters/[id]/attachments/[fileId]` | Tagihan, approval berurutan dan Storage | Lampiran wajib, dua rekening dan pengesahan berurutan belum dijalankan end-to-end | Aset pengesahan aktif belum dapat digunakan untuk UAT dummy | — | BELUM TERUJI |
| Finance dan admin sesuai kewenangan | Master Rekening `/master-rekening` | Rekening dan bank berotorisasi | Tambah/edit/persistensi serta penolakan lintas role belum diuji | — | — | BELUM TERUJI |
| Staff Accounting | Nomor otomatis, final dan dokumen `/surat/[id]`, `/api/letters/[id]/document` | Nomor, snapshot Storage serta audit | DOCX draf adalah ZIP Word valid. Finalisasi menerbitkan satu nomor serta PDF aktual. Supabase mencatat FINAL_PDF_STORED dan NUMBER_ISSUED | — | — | LULUS |
| Role bisnis | Retry dan penerbitan concurrent | Fungsi database dan counter atomik | Suite PostgreSQL lokal lulus. Retry paralel lewat Vercel pada nomor produksi belum dijalankan | — | — | BELUM TERUJI |
| Staff Accounting dan Finance | Pengiriman internal, baca dan terima `/surat/[id]` | Dispatch, penerima dan audit | Rina mengirim ke akun Doni. Doni membuka dan mengonfirmasi penerimaan. Audit INTERNAL_SENT, INTERNAL_READ dan INTERNAL_RECEIVE tercatat | — | — | LULUS |
| Role bisnis | Kotak Masuk/Keluar `/kotak-masuk`, `/kotak-keluar` | Dispatch dan hak penerima/pengirim | Transaksi internal diuji dari detail surat. Filter perangkat serta kedua tabel belum diuji menyeluruh | — | — | BELUM TERUJI |
| Role bisnis | Balasan resmi dari detail surat | Relasi balasan, nomor dan dispatch | PostgreSQL lokal lulus untuk retry. Skenario produksi belum dijalankan | — | — | BELUM TERUJI |
| Role bisnis | Disposisi `/disposisi`, API lampiran `/api/dispositions/[id]/attachments` dan `/[fileId]` | Tugas, versi hasil, Storage dan audit | PostgreSQL lokal lulus untuk retry alur. Pengiriman sampai hasil diterima belum diuji di produksi | — | — | BELUM TERUJI |
| Role bisnis | Notifikasi `/notifikasi` | Data berdasarkan penerima | Mutasi sudah dibaca dan pembaruan otomatis belum diuji di versi perbaikan | Halaman daftar sebelumnya menyimpan snapshot awal sepanjang tab terbuka | Gunakan snapshot server dan sertakan halaman pada penyegaran berkala | GAGAL |
| Staff Accounting dan GM | Pembatalan nomor dari detail surat | Otorisasi kepala unit, nomor tetap, audit | Rina mengajukan; Ahmad menyetujui. Nomor `02530-IN/ACH/SIA/11.2026` tetap tercatat Batal di Supabase dan Excel | — | — | LULUS |
| Role bisnis | Unduh template lewat `/api/kop/unduh` dan `/api/kop/[id]/unduh` | Template privat/otorisasi | Unduhan admin saja teruji. Pilihan unduhan untuk semua jenis dan role bisnis belum diuji | — | — | BELUM TERUJI |
| Staff dan Direktur | Akses lintas akun | Pemeriksaan akses server dan database | Staff Finance ditolak pada Master Organisasi; akun Direktur yang tidak terlibat mendapat 403 pada unduh dokumen draf uji. Variasi seluruh unit belum lengkap | — | — | LULUS |

## Pemeriksaan dan data uji

- Next.js build menjalankan langkah lint dan pemeriksaan tipe. Vitest menghasilkan 421 lulus, 2 dilewati. Suite PostgreSQL lokal lulus, termasuk konkurensi/retry. Uji migrasi forward lokal lulus dan mempertahankan 13 surat historis. Tidak ada migrasi baru.
- Surat internal yang bernomor telah dibatalkan lewat antarmuka. Surat uji revisi berstatus Ditolak tanpa nomor. Audit tidak mengaktifkan akun, mengubah penugasan, mengganti aset privat, atau mengirim ke penerima eksternal.
- Status GAGAL menandai temuan baseline, konfigurasi yang menghalangi skenario pengguna, atau perbaikan yang belum terverifikasi di browser produksi. BELUM TERUJI berarti operasi atau cakupan end-to-end belum lengkap.

## Insiden P0 — Unggah TTD Direktur

Log Vercel mencatat dua POST gagal pada 09.21.34 dan 09.22.42 WIB, digest `686733458`. Pemeriksaan isi PNG melempar error sebelum unggahan dan server action meneruskannya sebagai exception halaman. Pada 09.18–09.30 WIB, jumlah objek unggahan Direktur dan metadata yang berubah sama-sama nol.

Form pribadi kini menampilkan popup untuk kegagalan dan keberhasilan, memvalidasi batas berkas sebelum request, dan memuat ulang URL pratinjau saat versi berubah. Penolakan metadata yang definitif memicu penghapusan objek baru. Saat hasil RPC belum pasti, objek dipertahankan agar aset yang mungkin sudah aktif tidak rusak. Kasus tersebut masih memerlukan rekonsiliasi bila objek akhirnya tidak dirujuk.

UAT unggah/ganti lewat browser dengan akun Direktur dan SM, termasuk login ulang dan penggunaannya pada PDF eksternal/tagihan, masih terbuka. Perbaikan P0 belum dipromosikan ke produksi.

## Insiden pendaftaran — 30 November, 14.51 WIB

Supabase Auth mencatat POST /signup pada 14.50.59 WIB dengan HTTP 400 dan kode `email_address_invalid` untuk domain `.test`. Percobaan mencapai Supabase dan meminta konfirmasi email. Log Vercel tidak menampilkan entri yang cocok. Pemeriksaan relasi Auth, profil, dan permintaan aktivasi tidak menemukan akun baru pada rentang insiden atau pendaftaran parsial bertanda SIADocs.

Perbaikan memvalidasi domain uji sebelum signup, menerjemahkan respons Auth, menangani respons duplikat tersamarkan, dan memeriksa bahwa permintaan aktivasi benar-benar tercatat sebelum menampilkan konfirmasi. Form mempertahankan nama, email, jabatan, dan unit saat gagal dengan satu popup. Trigger dan RLS dipertahankan.

Baris pendaftaran tetap BELUM TERUJI untuk alur browser lengkap. UAT memerlukan alamat uji aktif yang boleh menerima email konfirmasi.

## Integrasi notifikasi pendaftaran dan surat

Pengajuan akun yang tersimpan kini menambah satu notifikasi per Super Admin aktif. Pengajuan tertunda sebelum migrasi ikut ditampilkan sekali. Notifikasi menautkan formulir pemeriksaan terkait dan memakai waktu pengajuan dalam WIB. Status pendaftaran dapat diperiksa melalui Masuk dengan kredensial akun yang sudah dikonfirmasi, termasuk sebelum profil diaktifkan.

| Pemicu | Penerima dan sumber |
| --- | --- |
| Pengajuan dan tahap persetujuan | Pembuat menerima konfirmasi. Penyetuju aktif pada tahap berjalan menerima permintaan dari RPC persetujuan. |
| Revisi, persetujuan, penolakan | Pembuat melalui transaksi keputusan. |
| Penerbitan nomor dan PDF final bertanda tangan R.05 | Pembuat melalui audit transaksi. Kedua jalur sebelumnya hanya menghasilkan audit. |
| Pengesahan lama | Pembuat melalui event SIGNATURE_APPLIED existing. |
| Pengiriman resmi dan balasan | To dan penerima distribusi yang sah melalui dispatch existing. Konfirmasi penerimaan dikirim ke pengirim. |
| Disposisi | Pelaksana atau pemberi tugas sesuai aksi dan tahap disposisi. |

Uji PostgreSQL mencakup penerima admin, pembatasan akses staff, penandaan dibaca, dan deduplikasi pendaftaran. Pengujian browser lintas akun sampai aktivasi masih terbuka. Uji otomatis PostgreSQL existing mencakup retry pengiriman, balasan dan disposisi.

## Pemulihan kata sandi

Tautan Masuk sebelumnya menuju `#`. Alur baru memanggil Supabase Auth `resetPasswordForEmail`, menukar kode PKCE dari email, lalu memanggil `updateUser` dalam sesi recovery yang terikat pada callback dan berumur pendek. Respons pengajuan tidak membedakan alamat yang terdaftar. Aturan peran dan aktivasi tidak disentuh.

Konfigurasi produksi yang harus diverifikasi sebelum promosi: Site URL `https://suratdigital-sig.vercel.app`, redirect exact `https://suratdigital-sig.vercel.app/lupa-kata-sandi/callback`, template pemulihan berbasis ConfirmationURL, serta SMTP yang menjangkau inbox uji. PKCE memerlukan browser yang sama. UAT penerimaan email, pembaruan kata sandi dan login ulang masih terbuka. Status audit: BELUM TERUJI end-to-end.
