-- =====================================================================
-- ASYST PMO — 01. PENGUATAN RLS TABEL profiles
-- STATUS: MENUNGGU PERSETUJUAN. Jangan dijalankan sebelum hasil 00_cek_kondisi.sql ditinjau.
--
-- Tidak mengubah skema (tidak menambah/menghapus kolom atau tabel) dan tidak menyentuh
-- akun / password / data proyek. Yang diubah hanya hak akses:
--   - RLS dipastikan AKTIF (tidak pernah dinonaktifkan).
--   - Pengguna login hanya dapat MEMBACA baris profilnya sendiri.
--   - Tidak ada yang dapat INSERT/UPDATE/DELETE profiles dari aplikasi (termasuk mengubah
--     role sendiri dari viewer menjadi po). Pengelolaan profil dilakukan admin lewat
--     Dashboard / SQL Editor (role postgres / service_role, yang memang melewati RLS).
--
-- Aman dijalankan ulang (idempoten).
-- =====================================================================

begin;

-- 1) RLS wajib aktif.
alter table public.profiles enable row level security;

-- 2) Cabut hak tulis dari role aplikasi; anon tidak butuh akses sama sekali.
revoke all on table public.profiles from anon;
revoke insert, update, delete, truncate, references, trigger on table public.profiles from authenticated;
grant select on table public.profiles to authenticated;

-- 3) Kebijakan baca: hanya baris milik sendiri.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_select_own'
  ) then
    create policy profiles_select_own
      on public.profiles
      for select
      to authenticated
      using ((select auth.uid()) = id);
  end if;
end $$;

commit;

-- ---------------------------------------------------------------------
-- 4) TINJAU KEBIJAKAN LAMA (manual, setelah melihat hasil query #2 di berkas 00)
-- Kebijakan PERMISSIVE di Postgres digabung dengan OR. Bila ada kebijakan lama yang lebih
-- longgar (mis. "Enable read access for all users" dengan USING (true), atau kebijakan
-- UPDATE untuk authenticated), kebijakan di atas tidak akan membatasinya.
-- Hapus kebijakan seperti itu SETELAH dikonfirmasi, contoh:
--   drop policy "Enable read access for all users" on public.profiles;
-- ---------------------------------------------------------------------

-- 5) VERIFIKASI (jalankan setelah commit)
select policyname, cmd, roles, qual from pg_policies
where schemaname = 'public' and tablename = 'profiles';

select grantee, privilege_type from information_schema.role_table_grants
where table_schema = 'public' and table_name = 'profiles' and grantee in ('anon', 'authenticated');
