-- Fase 5: Supabase Realtime untuk kehadiran tim (KABAG/HRD) dan pengajuan (badge/approval).
-- Idempoten: aman dijalankan ulang. Jalankan manual di Supabase SQL Editor (staging dulu).
-- Realtime memakai RLS yang sudah ada: pengguna hanya menerima perubahan baris yang boleh ia lihat.

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

do $$
declare
  tbl text;
  tables text[] := array[
    'attendances',
    'leave_requests',
    'overtime_requests',
    'attendance_corrections'
  ];
begin
  foreach tbl in array tables loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;
