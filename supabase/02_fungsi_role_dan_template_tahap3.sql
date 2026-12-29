-- =====================================================================
-- ASYST PMO — 02. FUNGSI ROLE + TEMPLATE KEBIJAKAN UNTUK TAHAP 3
-- STATUS: MEMBUTUHKAN PERSETUJUAN (menambah objek database baru).
--
-- Bagian A menambah satu fungsi dan satu constraint (perubahan skema) — jalankan hanya
-- setelah disetujui. Bagian B adalah TEMPLATE untuk tabel data proyek yang baru akan dibuat
-- di Tahap 3; seluruhnya dikomentari dan TIDAK untuk dijalankan sekarang.
-- =====================================================================

-- ---------------------------------------------------------------------
-- A1) Fungsi pembaca role pengguna yang sedang login.
-- SECURITY DEFINER agar kebijakan tabel lain dapat membaca role tanpa membuka tabel profiles.
-- search_path dikosongkan untuk mencegah pembajakan search_path.
-- (Cek dulu hasil query #9 di berkas 00 agar nama tidak bentrok.)
-- ---------------------------------------------------------------------
create or replace function public.app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = (select auth.uid())
$$;

revoke execute on function public.app_role() from public, anon;
grant execute on function public.app_role() to authenticated;

-- ---------------------------------------------------------------------
-- A2) (Opsional) Batasi nilai role hanya 'po' / 'viewer'.
-- NOT VALID → tidak memeriksa baris lama saat dibuat; VALIDATE memeriksanya setelah
-- hasil query #6 di berkas 00 memastikan tidak ada nilai lain.
-- ---------------------------------------------------------------------
-- alter table public.profiles add constraint profiles_role_check check (role in ('po', 'viewer')) not valid;
-- alter table public.profiles validate constraint profiles_role_check;

-- ---------------------------------------------------------------------
-- B) TEMPLATE TAHAP 3 — JANGAN DIJALANKAN SEKARANG.
-- Pola untuk setiap tabel data (periods, projects, weekly_snapshots, milestones, notes):
--   PO     : baca + tulis
--   Viewer : hanya baca
-- ---------------------------------------------------------------------
-- alter table public.<tabel> enable row level security;
-- revoke all on table public.<tabel> from anon;
-- grant select, insert, update, delete on table public.<tabel> to authenticated;  -- dibatasi lagi oleh policy di bawah
--
-- create policy <tabel>_select on public.<tabel>
--   for select to authenticated using (public.app_role() in ('po', 'viewer'));
-- create policy <tabel>_insert_po on public.<tabel>
--   for insert to authenticated with check (public.app_role() = 'po');
-- create policy <tabel>_update_po on public.<tabel>
--   for update to authenticated using (public.app_role() = 'po') with check (public.app_role() = 'po');
-- create policy <tabel>_delete_po on public.<tabel>
--   for delete to authenticated using (public.app_role() = 'po');
--
-- Storage (PDF Weekly Report) — bucket PRIVAT, mis. 'weekly-reports':
-- create policy weekly_reports_read on storage.objects
--   for select to authenticated using (bucket_id = 'weekly-reports' and public.app_role() in ('po', 'viewer'));
-- create policy weekly_reports_write_po on storage.objects
--   for insert to authenticated with check (bucket_id = 'weekly-reports' and public.app_role() = 'po');
-- create policy weekly_reports_update_po on storage.objects
--   for update to authenticated using (bucket_id = 'weekly-reports' and public.app_role() = 'po');
-- create policy weekly_reports_delete_po on storage.objects
--   for delete to authenticated using (bucket_id = 'weekly-reports' and public.app_role() = 'po');
