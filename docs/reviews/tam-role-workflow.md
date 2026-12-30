# Evaluasi TAM SIADocs R.05 — 30 Desember 2026

Basis: main production 333210d95e1d998bc766f3133175534461a562e9. Analisis heuristik terhadap kode (bukan skor survei atau UAT). Halaman login production telah diamati; halaman berautentikasi belum diuji langsung lintas akun.

## Alur dan titik friksi

| Role/mandat | Alur yang dipertahankan | Friksi yang ditangani |
| --- | --- | --- |
| Staff | Buat/unggah surat → pilih penerima → pengirim resmi mengikuti resolusi hierarki → simpan/preview/ajukan → koreksi jika diminta. Penerima disposisi mengerjakan, mengajukan hasil, lalu menunggu pemeriksaan pemberi. | Kejelasan Buat Surat/Ambil Nomor, pengirim resmi vs pembuat, revisi masuk daftar tugas, langkah berikutnya. |
| GM | Buat surat dan/atau pengirim resmi sesuai eligibilitas; keputusan atas versi aktif jika ditugaskan, pengiriman setelah final sesuai canDispatch; kelola disposisi menurut bawahan langsung. | Persetujuan langsung dari Dashboard; draft milik pembuat lain dibedakan dari tugas persetujuan; tidak mengarahkan pembuat yang tak berwenang untuk mengirim. |
| SM | Sama seperti GM dengan kewenangan existing; bila ditunjuk sebagai pengirim/penandatangan eksternal, periksa dan sahkan, kemudian unduh dokumen final; tindak lanjut disposisi sesuai mandat. | Daftar tanda tangan hanya saat signer akun ini PENDING, petunjuk pengesahan/PDF final sesuai tombol yang ada. |
| DIR | Persetujuan/pengesahan sesuai penugasan; tagihan mengikuti SM lalu DIR, instruksi disposisi dan hasil berjenjang. | Aksi persetujuan langsung ke dokumen, status menunggu hasil bawahan, perbedaan final/kirim/terima. |
| Finance (unit, bukan role baru) | Surat tagihan, rekening/rincian/lampiran serta urutan persetujuan/TTD tetap. | Petunjuk form dan tugas persetujuan sesuai data existing, tanpa memberi mandat baru. |
| Super Admin | Administrasi akun, organisasi, master, bank, register dan log; tidak otomatis menjadi penyetuju atau pembaca surat. | Kesiapan administrasi dan aktivitas sistem lebih dekat ke bagian atas Dashboard. |

Penerima utama: baca surat terkirim lalu konfirmasi penerimaan; CC tidak memiliki tombol konfirmasi utama. Pengirim resmi dapat berbeda dari pembuat dan dokumen final belum berarti dikirim. Impor nomor saja menampilkan petunjuk memasukkan nomor pada dokumen asli, bukan instruksi tanda tangan/pengiriman yang tidak tersedia.

PU: tugas dan akses dokumen yang relevan lebih mudah ditemukan, mengurangi pekerjaan menelusuri menu. PEOU: petunjuk langkah sesuai status dan kewenangan, formulir dengan penjelasan tepat di field, satu bagian tugas utama di dashboard.

Batas perubahan: tidak mengubah aturan bisnis, autentikasi, RPC, skema, RLS, data, persyaratan dokumen, counter nomor, urutan persetujuan, maupun handler transaksi. Perubahan query Dashboard hanya menampilkan penugasan yang ada di RLS sesi pengguna. Tidak menyatakan pengukuran penerimaan pengguna nyata dari tes kode.

Verifikasi: lihat CI pada branch feat/tam-role-workflow. UAT lintas akun nyata tetap perlu dilaksanakan dengan akun uji yang berwenang.
