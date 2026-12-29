-- =====================================================================
-- ASYST PMO — 00. CEK KONDISI SUPABASE (HANYA MEMBACA, TIDAK MENGUBAH APA PUN)
-- Jalankan di Supabase Dashboard → SQL Editor. Kirimkan hasil tiap query
-- sebelum menjalankan berkas 01/02, agar perubahan tidak didasarkan pada asumsi.
-- =====================================================================

-- 1) Status RLS semua tabel di schema public
select c.relname            as tabel,
       c.relrowsecurity     as rls_aktif,
       c.relforcerowsecurity as rls_dipaksa_untuk_pemilik
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by 1;

-- 2) Kebijakan (policy) yang sudah ada pada tabel profiles
select policyname, permissive, cmd, roles, qual as using_expr, with_check
from pg_policies
where schemaname = 'public' and tablename = 'profiles'
order by policyname;

-- 3) Hak (GRANT) role anon & authenticated pada tabel profiles
select grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and table_name = 'profiles'
  and grantee in ('anon', 'authenticated')
order by grantee, privilege_type;

-- 4) Struktur kolom tabel profiles
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
order by ordinal_position;

-- 5) Constraint pada profiles (mis. pembatasan nilai role)
select conname, pg_get_constraintdef(oid) as definisi
from pg_constraint
where conrelid = 'public.profiles'::regclass;

-- 6) Nilai role yang dipakai
select role, count(*) as jumlah
from public.profiles
group by role
order by role;

-- 7) Pemetaan akun login ↔ profil (memastikan dua akun yang ada punya profil & role benar)
select u.email, u.email_confirmed_at is not null as terkonfirmasi, p.full_name, p.role
from auth.users u
left join public.profiles p on p.id = u.id
order by u.email;

-- 8) Trigger pada auth.users (mis. pembuatan profil otomatis saat sign up)
select tgname, pg_get_triggerdef(t.oid) as definisi
from pg_trigger t
where t.tgrelid = 'auth.users'::regclass and not t.tgisinternal;

-- 9) Fungsi yang sudah ada di schema public (menghindari nama yang bentrok)
select p.proname, pg_get_function_identity_arguments(p.oid) as argumen, p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
order by 1;

-- 10) Bucket Storage yang ada
select id, name, public from storage.buckets order by id;
