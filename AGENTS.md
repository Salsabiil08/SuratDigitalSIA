# AGENTS.md — SIADocs

## Acuan revisi aktif

[SIADocs R.05](docs/spec/09-siadocs-r05.md) mengungguli aturan R.04 yang bertentangan, khususnya pengirim resmi, review, TTD internal, penomoran manual, pengesahan luar sistem untuk tagihan, dan dokumen final. Pertahankan dokumen final lama, identitas audit, counter, dan versi historis. Perubahan database harus berupa migrasi forward-only. R.05 belum aktif di produksi sampai semua tahap siap dan pemeriksaan lulus.


## Pekerjaan aktif dan batas persetujuan

Basis implementasi yang disetujui adalah **Salsabiil08/SuratDigitalSIA**. Jangan merekonsiliasi ke `Salsabiil08/SIAdocs` atau mengganti stack.

PR-00–08 dan perubahan lanjutan mengikuti branch serta commit terbaru pada `main`; jangan menghidupkan kembali branch historis yang tertinggal atau merekonsiliasi ke `Salsabiil08/SIAdocs`. Pengguna secara eksplisit mengizinkan perubahan, merge, migrasi forward-only, dan deployment ke infrastruktur production existing untuk kelanjutan SIADocs R.05. Izin ini bukan izin mengabaikan gate: jangan bypass CI merah, jangan klaim UAT Auth/Storage lintas akun atau keputusan perusahaan PASS tanpa bukti aktual, dan jangan promosikan fitur yang belum lulus seluruh pengujian alur. Lakukan pemeriksaan kompatibilitas migrasi terhadap riwayat Supabase sebelum perubahan DB; jangan reset, menghapus data, mengubah migrasi terpakai, atau memperlebar grant/RLS. Pertahankan staging terpisah bila tersedia, tanpa kredensial production. Tidak membuat proyek baru atau fase PR-09. Jika ada blocker akses atau gate kritis gagal, hentikan hanya promosi yang terdampak dan laporkan bukti serta langkah yang masih diperlukan.

## Acuan dan cara membaca

1. Instruksi pengguna terbaru serta keputusan yang tercatat di [spesifikasi target R.04](docs/spec/08-alur-ndo-r04.md).
2. [Revisi fitur production](docs/spec/00-revisi-alur.md), [baseline terkunci](docs/baselines/production-2026-11-18.md), dan [rencana migrasi](docs/plans/R04_NDO_MIGRATION_PLAN.md).
3. Blueprint SIADocs R.03 untuk invarian SIA yang tidak direvisi; User Guide NDO untuk referensi adaptasi, bukan seluruh fitur wajib.
4. Spesifikasi/panduan lama bertanda historis hanya untuk penelusuran. PDF/DOCX R.04 lama tidak mengalahkan keputusan terbaru.
5. Kode dan migrasi pada baseline menjelaskan implementasi aktual; keberadaan halaman, tabel, atau checklist bukan bukti fitur selesai.

Mulai dari [docs/INDEX.md](docs/INDEX.md) dan tugas aktif di [tasks/BACKLOG.md](tasks/BACKLOG.md). Baca file relevan saja. Bila ada konflik bisnis yang belum diputuskan, catat di `docs/FINDINGS.md` dan hentikan bagian yang bergantung pada keputusan itu; pilihan teknis rutin tidak perlu konfirmasi ulang.

## Invarian yang dipertahankan

- Pertahankan fitur production: editor isi/format dan pratinjau, draft/koreksi/versi, nomor resmi, dua jalur pengesahan, stempel opsional, disposisi dua arah, Auth, Storage privat, audit, pembatalan, identitas merah–oranye, dan nama **Dashboard**. Jangan membangun ulang aplikasi.
- Internal: satu penerima utama di organisasi, tanpa TTD untuk komunikasi biasa, maksimal satu TTD formal. Eksternal: identitas penerima luar dan satu SM/Direktur. Tagihan: pengaju Finance, rincian/lampiran wajib, dua persetujuan dan TTD SM lalu Direktur. SM berlaku lintas organisasi, bukan hanya Finance. Tembusan default nonaktif; aktivasi memerlukan penetapan perusahaan dan tidak memberi kewajiban balasan otomatis.
- Nomor hanya melalui tindakan eksplisit Terbitkan Nomor Surat setelah syarat sah. Persetujuan tidak menerbitkan nomor otomatis. Counter atomik/idempoten per seri dan tahun WIB; nomor tidak diubah, direset, atau dipakai ulang, termasuk setelah pembatalan. Pemulihan dokumen memakai nomor yang sama.
- Jangan mengubah otomatis **13 surat lama yang belum memiliki versi dokumen**. Jangan mengarang dokumen, tanda tangan, review, pengiriman, atau bukti terima. Rekonsiliasi memerlukan berkas asli, kewenangan, dan persetujuan tersendiri.
- Dokumen final terkunci; finalisasi dokumen berbeda dari pengiriman, penerimaan, dan penyelesaian alur. Unduh bukan kirim, dibaca bukan diterima, nomor bukan bukti pengesahan.
- Target akses penerima baru diberikan setelah pengiriman resmi terhadap versi/hash terkirim. Hak reviewer/penyetuju/penandatangan berdasarkan penugasan diperiksa terpisah. Kekurangan baseline tetap tercatat sebagai GAP, bukan diklaim sudah diperbaiki.
- Reviewer hanya memberi catatan, menyetujui hasil pemeriksaan, atau meminta revisi; pembuat yang mengubah isi. Reviewer, penyetuju, dan penandatangan adalah peran berbeda. Hindari approval duplikat jika pembuat juga pejabat berwenang; penerbitan dan TTD tetap eksplisit.
- Konfigurasi awal kategori: Permohonan/Laporan wajib review; Pemberitahuan opsional. Pertimbangkan pasangan jenis–kategori dan kewenangan perusahaan. Ini konfigurasi awal **belum tervalidasi perusahaan**, bukan kebijakan final yang boleh diterapkan ke production dari PR-00.
- Disposisi hanya selesai sesudah pemberi memeriksa dan menerima hasil. Balasan resmi adalah surat baru berelasi, dengan identitas/versi/nomor sendiri. Jangan menimpa surat asal.
- `IN_APP`: penandatangan sah memeriksa lalu menerapkan gambar TTD atau mengunggah hasil basah melalui akunnya. Stempel opsional sesuai kewenangan. `EXTERNAL`: unduh untuk pengesahan luar tanpa kewajiban unggah. Gambar TTD bukan TTE tersertifikasi. Tanpa OCR atau penempatan nomor/TTD sembarangan.
- Super Admin tidak otomatis mendapat kewenangan bisnis atau akses isi surat. Identitas aktor dari sesi Auth terverifikasi; server dan RLS menegakkan hak. Secret/service role hanya server, berkas privat, audit append-only dan tanpa isi dokumen.

## Disiplin perubahan dan bukti

- Satu PR kecil sesuai persetujuan. Perubahan database lewat migrasi aditif baru setelah pengujian lokal/staging; jangan mengubah migrasi terpakai atau memperlebar grant untuk mengatasi RLS.
- Jangan menganggap target baru sudah diimplementasikan. Pisahkan baseline teruji, GAP, rencana, dan hasil UAT.
- Batas historis PR-00: tidak mengubah `src/`, `supabase/`, dependensi, CI, atau PDF/DOCX blueprint. Satu pengecualian konfigurasi: `vercel.json` boleh mencegah auto-deploy **hanya branch PR-00**, tanpa mengubah main/project production. PR-01 memperketat notifikasi. PR-02 menambah kategori/review versi terpisah. PR-03 menambah approval terpisah melalui migrasi aditif dan memperbaiki fixture secara terpisah; PR-04 menambah pengiriman internal. PR-05 menambah antarmuka/daftar read-only yang memakai sesi/RLS, pengaman deployment diperluas hanya ke branch PR-05. PR-06 menambah relasi aditif dan pemenuhan balasan atomik dengan pengiriman, pengaman ditambah hanya untuk branch PR-06. PR-07 mengintegrasikan disposisi existing dengan bukti hasil/pengiriman dan riwayat aditif; pengaman ditambah hanya untuk branch PR-07.
- Jalankan `npm run check` (typecheck + Vitest, termasuk PGlite). `npm run test:db` adalah suite PostgreSQL terpisah; jangan mengklaimnya dijalankan oleh `check`. Build lokal bukan deployment. Untuk dokumentasi, periksa tautan, konsistensi keputusan, dan diff runtime/migrasi.
- Perbarui status tugas dan laporkan bukti yang benar-benar dijalankan. Jangan menandai UAT seluruh target selesai karena tes otomatis PR-08 lulus.
