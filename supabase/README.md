# Konfigurasi Supabase — ASYST PMO Dashboard

Berkas di folder ini **tidak dijalankan otomatis** oleh aplikasi. Semuanya dijalankan manual oleh admin di Supabase Dashboard setelah disetujui.

## Kondisi yang sudah terverifikasi (4 Des 2026, uji anonim dengan kunci publishable)

| Pemeriksaan | Hasil |
|---|---|
| `anon` membaca `public.profiles` | Ditolak (`permission denied for table profiles`). Aman. |
| Endpoint skema REST (`/rest/v1/`) | Ditolak untuk kunci publishable. Aman. |
| Pendaftaran akun publik (`disable_signup`) | **Masih aktif (false).** Perlu dimatikan, lihat langkah 1. |

Kebijakan untuk role `authenticated` belum bisa diperiksa tanpa login. Karena itu jalankan `00_cek_kondisi.sql` dulu.

## Urutan langkah

1. **Matikan pendaftaran akun publik** (konfigurasi, bukan SQL).
   Buka Supabase Dashboard, lalu Authentication, Sign In / Providers. Matikan **Allow new users to sign up**.
   Selama opsi ini aktif, siapa pun yang memegang kunci publishable bisa membuat akun lewat API. Akun tanpa baris `profiles` memang tetap ditolak oleh aplikasi, tetapi pintu ini sebaiknya ditutup. Akun `po_asyst` dan `viewer_asyst` yang sudah ada tidak terpengaruh.
2. **Jalankan `00_cek_kondisi.sql`** (hanya membaca), lalu kirimkan hasilnya.
3. **Setelah disetujui**, jalankan `01_rls_profiles.sql`. Berkas ini tidak mengubah skema: RLS tetap aktif, pengguna hanya bisa membaca profilnya sendiri, dan tidak ada yang bisa mengubah role dari aplikasi.
4. **Setelah disetujui (Tahap 3)**, jalankan `02_fungsi_role_dan_template_tahap3.sql` bagian A. Bagian B adalah template kebijakan untuk tabel data proyek dan bucket Storage. Template itu baru dipakai saat data dipindah ke database.

> **Catatan:** SQL Editor Supabase hanya menampilkan hasil query terakhir dalam satu eksekusi. Untuk memeriksa semuanya sekaligus, jalankan `03_verifikasi_ringkas.sql`. Hasilnya berupa satu tabel.

## Batas keamanan saat ini

- Role pengguna dibaca dari `public.profiles` yang dilindungi RLS, bukan dari input pengguna.
- Frontend memeriksa hak akses di setiap aksi (`ASYST_AUTH.assert`), tidak hanya dengan menyembunyikan menu.
- **Namun data laporan masih berupa file statis (`data/asyst-data.js`) dan IndexedDB per browser.** Selama data belum ada di database, belum ada data bersama yang bisa dijaga RLS. Viewer yang mengutak-atik browsernya sendiri hanya mengubah salinan di perangkatnya, tidak memengaruhi pengguna lain. Penegakan sisi server untuk "tambah/hapus laporan" baru berlaku penuh di Tahap 3, saat data dan PDF pindah ke tabel dan Storage dengan kebijakan di berkas 02.
