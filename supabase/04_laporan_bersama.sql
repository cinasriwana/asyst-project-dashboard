-- Prasyarat: weekly_reports memakai RLS (po menulis, po dan viewer membaca).
-- Bucket weekly-reports harus privat dan khusus po untuk SELECT, INSERT, DELETE.
begin;
alter table public.weekly_reports
  add column if not exists dashboard_data jsonb
  check (dashboard_data is null or (
    jsonb_typeof(dashboard_data) = 'object' and dashboard_data->>'id' = id
  ));

do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.weekly_reports'::regclass)
     or not exists (select 1 from storage.buckets where id = 'weekly-reports' and not public)
  then
    raise exception 'Periksa RLS weekly_reports dan bucket privat sebelum melanjutkan.';
  end if;
end $$;

grant select, insert, update, delete on public.weekly_reports to authenticated;
commit;
