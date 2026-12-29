-- =====================================================================
-- ASYST PMO — 03. VERIFIKASI RINGKAS (HANYA MEMBACA)
-- SQL Editor Supabase hanya menampilkan hasil query TERAKHIR. Karena itu semua
-- pemeriksaan penting digabung menjadi SATU tabel hasil. Jalankan, lalu kirim hasilnya.
-- =====================================================================
select cek, objek, nilai from (
  select 'rls_tabel' as cek, c.relname::text as objek, c.relrowsecurity::text as nilai
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
  union all
  select 'policy_profiles', policyname || ' [' || cmd || ', ' || permissive || ', ' || array_to_string(roles, ',') || ']',
         coalesce('using: ' || qual, '') || coalesce(' | check: ' || with_check, '')
  from pg_policies where schemaname = 'public' and tablename = 'profiles'
  union all
  select 'grant_profiles', grantee::text, string_agg(privilege_type, ', ' order by privilege_type)
  from information_schema.role_table_grants
  where table_schema = 'public' and table_name = 'profiles' and grantee in ('anon', 'authenticated')
  group by grantee
  union all
  select 'akun', u.email::text, coalesce(p.role, '(TANPA PROFIL)') || ' | ' || coalesce(p.full_name, '-')
  from auth.users u left join public.profiles p on p.id = u.id
  union all
  select 'constraint_profiles', conname::text, pg_get_constraintdef(oid)
  from pg_constraint where conrelid = 'public.profiles'::regclass
  union all
  select 'trigger_auth_users', tgname::text, pg_get_triggerdef(t.oid)
  from pg_trigger t where t.tgrelid = 'auth.users'::regclass and not t.tgisinternal
  union all
  select 'fungsi_public', p.proname::text, case when p.prosecdef then 'security definer' else 'security invoker' end
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  union all
  select 'policy_storage', policyname || ' [' || cmd || ']', coalesce('using: ' || qual, '') || coalesce(' | check: ' || with_check, '')
  from pg_policies where schemaname = 'storage' and tablename = 'objects'
  union all
  select 'bucket', id::text, case when public then 'PUBLIK' else 'privat' end
  from storage.buckets
) hasil
order by cek, objek;
