-- Migrasi untuk database Supabase yang sudah berjalan.
-- Jalankan di Supabase -> SQL Editor.
-- Menambah jam operasional per lokasi/cabang untuk setiap hari (0 = Senin ... 6 = Minggu).

create table if not exists public.branch_operating_hours (
  id uuid primary key default gen_random_uuid(),
  office_location_id uuid not null references public.office_locations(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  is_closed boolean not null default false,
  open_time time,
  close_time time,
  created_at timestamptz not null default now(),
  unique (office_location_id, day_of_week)
);

alter table public.branch_operating_hours enable row level security;

drop policy if exists branch_hours_select on public.branch_operating_hours;
create policy branch_hours_select on public.branch_operating_hours for select to authenticated using (true);

drop policy if exists branch_hours_admin on public.branch_operating_hours;
create policy branch_hours_admin on public.branch_operating_hours for all to authenticated
  using (public.current_user_role() = 'hrd') with check (public.current_user_role() = 'hrd');
