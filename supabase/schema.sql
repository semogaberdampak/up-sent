-- ============================================================
-- Sistem Presensi & Manajemen Kehadiran Karyawan
-- Skema database Supabase (PostgreSQL)
-- Jalankan di Supabase -> SQL Editor
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- ENUM ----------
do $$ begin
  create type public.user_role as enum ('employee', 'kabag', 'hrd');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.attendance_status as enum
    ('hadir_tepat_waktu', 'terlambat', 'pulang_cepat', 'alpha', 'dinas_luar');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.geofence_status as enum ('dalam_radius', 'luar_radius', 'gps_missing');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.request_status as enum ('pending_kabag', 'pending_hrd', 'approved', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.leave_type as enum
    ('cuti_tahunan', 'cuti_sakit', 'cuti_melahirkan', 'cuti_khusus',
     'izin_terlambat', 'izin_pulang_awal', 'izin_keperluan');
exception when duplicate_object then null; end $$;

-- ---------- TABEL ----------
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  code text unique,
  created_at timestamptz not null default now()
);

create table if not exists public.shifts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_time time not null,
  end_time time not null,
  late_tolerance_minutes integer not null default 0,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.branch_operating_hours (
  id uuid primary key default gen_random_uuid(),
  office_location_id uuid not null references public.office_locations(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6), -- 0 = Senin ... 6 = Minggu
  is_closed boolean not null default false,
  open_time time,
  close_time time,
  created_at timestamptz not null default now(),
  unique (office_location_id, day_of_week)
);

create table if not exists public.office_locations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'pusat' check (category in ('pusat', 'cabang')),
  latitude double precision not null,
  longitude double precision not null,
  radius_meters integer not null default 100 check (radius_meters > 0),
  allow_outside boolean not null default false, -- true = luar radius ditandai "Dinas Luar"
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text,
  role public.user_role not null default 'employee',
  department_id uuid references public.departments(id) on delete set null,
  placement_type text not null default 'pusat' check (placement_type in ('pusat', 'cabang')),
  office_location_id uuid references public.office_locations(id) on delete set null,
  position text,
  phone text,
  photo_url text,
  leave_quota numeric(5,1) not null default 12, -- sisa kuota cuti tahunan
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.departments
  add column if not exists kabag_id uuid references public.profiles(id) on delete set null;

create table if not exists public.attendances (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles(id) on delete cascade,
  shift_id uuid references public.shifts(id) on delete set null,
  office_location_id uuid references public.office_locations(id) on delete set null,
  attendance_date date not null default current_date,
  check_in_at timestamptz,
  check_out_at timestamptz,
  check_in_lat double precision,
  check_in_lon double precision,
  check_in_accuracy double precision,
  check_in_distance_m double precision,
  check_out_lat double precision,
  check_out_lon double precision,
  check_out_accuracy double precision,
  check_out_distance_m double precision,
  check_in_photo text,
  check_out_photo text,
  status public.attendance_status not null default 'hadir_tepat_waktu',
  check_in_geofence public.geofence_status not null default 'dalam_radius',
  check_out_geofence public.geofence_status,
  late_minutes integer not null default 0,
  early_leave_minutes integer not null default 0,
  is_mock_location boolean not null default false,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, attendance_date)
);

create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles(id) on delete cascade,
  leave_type public.leave_type not null,
  start_date date not null,
  end_date date not null,
  half_day boolean not null default false,
  total_days numeric(5,1) not null default 1,
  reason text not null,
  attachment_url text,
  status public.request_status not null default 'pending_kabag',
  rejection_reason text,
  kabag_id uuid references public.profiles(id) on delete set null,
  kabag_reviewed_at timestamptz,
  hrd_id uuid references public.profiles(id) on delete set null,
  hrd_reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create table if not exists public.overtime_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles(id) on delete cascade,
  work_date date not null,
  start_time time not null,
  end_time time not null,
  duration_minutes integer not null default 0,
  description text not null,
  attachment_url text,
  status public.request_status not null default 'pending_kabag',
  rejection_reason text,
  kabag_id uuid references public.profiles(id) on delete set null,
  kabag_reviewed_at timestamptz,
  hrd_id uuid references public.profiles(id) on delete set null,
  hrd_reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.attendance_corrections (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles(id) on delete cascade,
  attendance_id uuid references public.attendances(id) on delete set null,
  correction_type text not null check (correction_type in ('check_in', 'check_out')),
  correction_date date not null,
  corrected_time timestamptz not null,
  reason text not null,
  attachment_url text,
  status public.request_status not null default 'pending_kabag',
  rejection_reason text,
  kabag_id uuid references public.profiles(id) on delete set null,
  kabag_reviewed_at timestamptz,
  hrd_id uuid references public.profiles(id) on delete set null,
  hrd_reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.holidays (
  id uuid primary key default gen_random_uuid(),
  holiday_date date not null unique,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null,
  target_role public.user_role, -- null = semua role
  is_active boolean not null default true,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_attendances_employee_date
  on public.attendances (employee_id, attendance_date desc);
create index if not exists idx_leave_employee on public.leave_requests (employee_id, created_at desc);
create index if not exists idx_overtime_employee on public.overtime_requests (employee_id, created_at desc);
create index if not exists idx_corrections_employee on public.attendance_corrections (employee_id, created_at desc);
create index if not exists idx_profiles_department on public.profiles (department_id);
create index if not exists idx_profiles_office_location on public.profiles (office_location_id);

-- ---------- HELPER FUNCTIONS (SECURITY DEFINER) ----------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create or replace function public.current_user_role()
returns public.user_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.current_department_id()
returns uuid
language sql stable security definer set search_path = public as $$
  select department_id from public.profiles where id = auth.uid();
$$;

create or replace function public.current_kabag_department_id()
returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select id from public.departments where kabag_id = auth.uid() limit 1),
    (select department_id from public.profiles where id = auth.uid())
  );
$$;

-- Trigger: buat profil otomatis saat user auth terdaftar
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.email,
    coalesce((new.raw_user_meta_data->>'role')::public.user_role, 'employee')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Trigger updated_at untuk semua tabel yang punya kolom updated_at
drop trigger if exists trg_profiles_updated on public.profiles;
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_attendances_updated on public.attendances;
create trigger trg_attendances_updated before update on public.attendances
  for each row execute function public.set_updated_at();

drop trigger if exists trg_leave_updated on public.leave_requests;
create trigger trg_leave_updated before update on public.leave_requests
  for each row execute function public.set_updated_at();

drop trigger if exists trg_overtime_updated on public.overtime_requests;
create trigger trg_overtime_updated before update on public.overtime_requests
  for each row execute function public.set_updated_at();

drop trigger if exists trg_corrections_updated on public.attendance_corrections;
create trigger trg_corrections_updated before update on public.attendance_corrections
  for each row execute function public.set_updated_at();

-- Hitung total hari cuti otomatis
create or replace function public.calc_leave_days()
returns trigger language plpgsql as $$
begin
  if new.half_day and new.start_date = new.end_date then
    new.total_days = 0.5;
  else
    new.total_days = (new.end_date - new.start_date + 1) - case when new.half_day then 0.5 else 0 end;
  end if;
  return new;
end $$;

drop trigger if exists trg_leave_calc_days on public.leave_requests;
create trigger trg_leave_calc_days before insert or update of start_date, end_date, half_day
  on public.leave_requests
  for each row execute function public.calc_leave_days();

-- Hitung durasi lembur otomatis (menit)
create or replace function public.calc_overtime_duration()
returns trigger language plpgsql as $$
begin
  new.duration_minutes = greatest(
    0,
    floor(extract(epoch from (
      (case when new.end_time >= new.start_time then new.work_date else new.work_date + 1 end) + new.end_time
      - (new.work_date + new.start_time)
    )) / 60)::integer
  );
  return new;
end $$;

drop trigger if exists trg_overtime_calc on public.overtime_requests;
create trigger trg_overtime_calc before insert or update of work_date, start_time, end_time
  on public.overtime_requests
  for each row execute function public.calc_overtime_duration();

-- Trigger: potong kuota cuti tahunan saat status menjadi approved (sekali saja)
create or replace function public.apply_leave_approval()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved'
     and new.leave_type = 'cuti_tahunan' then
    update public.profiles
      set leave_quota = greatest(0, leave_quota - new.total_days)
      where id = new.employee_id;
  end if;
  return new;
end $$;

drop trigger if exists trg_leave_apply_approval on public.leave_requests;
create trigger trg_leave_apply_approval after update of status on public.leave_requests
  for each row execute function public.apply_leave_approval();

-- Trigger: terapkan koreksi presensi saat disetujui
create or replace function public.apply_attendance_correction()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' then
    -- pastikan baris presensi ada untuk tanggal koreksi
    insert into public.attendances (employee_id, attendance_date, status)
    values (new.employee_id, new.correction_date, 'hadir_tepat_waktu')
    on conflict (employee_id, attendance_date) do nothing;

    if new.correction_type = 'check_in' then
      update public.attendances
        set check_in_at = new.corrected_time
        where employee_id = new.employee_id and attendance_date = new.correction_date;
    else
      update public.attendances
        set check_out_at = new.corrected_time
        where employee_id = new.employee_id and attendance_date = new.correction_date;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_correction_apply on public.attendance_corrections;
create trigger trg_correction_apply after update of status on public.attendance_corrections
  for each row execute function public.apply_attendance_correction();

-- Fungsi review terpadu untuk KABAG dan HRD (memudahkan aplikasi)
create or replace function public.review_request(
  p_table text,
  p_id uuid,
  p_action text,          -- 'approve' | 'reject'
  p_reason text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_role public.user_role := public.current_user_role();
  v_emp uuid;
  v_dept uuid;
  v_status public.request_status;
begin
  if p_table not in ('leave_requests', 'overtime_requests', 'attendance_corrections') then
    raise exception 'Tabel tidak dikenal';
  end if;

  execute format('select employee_id, status from public.%I where id = $1 for update', p_table)
    into v_emp, v_status using p_id;
  if v_emp is null then raise exception 'Pengajuan tidak ditemukan'; end if;

  if v_role = 'kabag' then
    select department_id into v_dept from public.profiles where id = v_emp;
    if v_dept is distinct from public.current_kabag_department_id() then
      raise exception 'Bukan anggota divisi Anda';
    end if;
    if v_status <> 'pending_kabag' then raise exception 'Status tidak valid untuk KABAG'; end if;
    if p_action = 'approve' then
      execute format('update public.%I set status = $2::public.request_status, kabag_id = auth.uid(), kabag_reviewed_at = now() where id = $1', p_table)
        using p_id, 'pending_hrd';
    else
      execute format('update public.%I set status = $2::public.request_status, rejection_reason = $3, kabag_id = auth.uid(), kabag_reviewed_at = now() where id = $1', p_table)
        using p_id, 'rejected', p_reason;
    end if;
  elsif v_role = 'hrd' then
    if v_status not in ('pending_hrd', 'pending_kabag') then raise exception 'Status tidak valid untuk HRD'; end if;
    if p_action = 'approve' then
      execute format('update public.%I set status = $2::public.request_status, hrd_id = auth.uid(), hrd_reviewed_at = now() where id = $1', p_table)
        using p_id, 'approved';
    else
      execute format('update public.%I set status = $2::public.request_status, rejection_reason = $3, hrd_id = auth.uid(), hrd_reviewed_at = now() where id = $1', p_table)
        using p_id, 'rejected', p_reason;
    end if;
  else
    raise exception 'Hanya KABAG atau HRD yang dapat menyetujui';
  end if;
end $$;

-- ---------- ROW LEVEL SECURITY ----------
alter table public.departments enable row level security;
alter table public.shifts enable row level security;
alter table public.office_locations enable row level security;
alter table public.profiles enable row level security;
alter table public.attendances enable row level security;
alter table public.leave_requests enable row level security;
alter table public.overtime_requests enable row level security;
alter table public.attendance_corrections enable row level security;
alter table public.holidays enable row level security;
alter table public.announcements enable row level security;

-- departments
drop policy if exists departments_select on public.departments;
create policy departments_select on public.departments for select to authenticated using (true);
drop policy if exists departments_admin on public.departments;
create policy departments_admin on public.departments for all to authenticated
  using (public.current_user_role() = 'hrd') with check (public.current_user_role() = 'hrd');

-- shifts
drop policy if exists shifts_select on public.shifts;
create policy shifts_select on public.shifts for select to authenticated using (true);
drop policy if exists shifts_admin on public.shifts;
create policy shifts_admin on public.shifts for all to authenticated
  using (public.current_user_role() = 'hrd') with check (public.current_user_role() = 'hrd');

-- branch_operating_hours
alter table public.branch_operating_hours enable row level security;
drop policy if exists branch_hours_select on public.branch_operating_hours;
create policy branch_hours_select on public.branch_operating_hours for select to authenticated using (true);
drop policy if exists branch_hours_admin on public.branch_operating_hours;
create policy branch_hours_admin on public.branch_operating_hours for all to authenticated
  using (public.current_user_role() = 'hrd') with check (public.current_user_role() = 'hrd');

-- office_locations
drop policy if exists office_select on public.office_locations;
create policy office_select on public.office_locations for select to authenticated using (true);
drop policy if exists office_admin on public.office_locations;
create policy office_admin on public.office_locations for all to authenticated
  using (public.current_user_role() = 'hrd') with check (public.current_user_role() = 'hrd');

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or public.current_user_role() = 'hrd'
    or (public.current_user_role() = 'kabag' and department_id = public.current_department_id())
  );
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and role = public.current_user_role());
drop policy if exists profiles_hrd_all on public.profiles;
create policy profiles_hrd_all on public.profiles for all to authenticated
  using (public.current_user_role() = 'hrd') with check (public.current_user_role() = 'hrd');

-- attendances
drop policy if exists attendances_select on public.attendances;
create policy attendances_select on public.attendances for select to authenticated
  using (
    employee_id = auth.uid()
    or public.current_user_role() = 'hrd'
    or (
      public.current_user_role() = 'kabag'
      and employee_id in (
        select id from public.profiles where department_id = public.current_kabag_department_id()
      )
    )
  );
drop policy if exists attendances_insert_own on public.attendances;
create policy attendances_insert_own on public.attendances for insert to authenticated
  with check (employee_id = auth.uid());
drop policy if exists attendances_update on public.attendances;
create policy attendances_update on public.attendances for update to authenticated
  using (
    employee_id = auth.uid()
    or public.current_user_role() = 'hrd'
    or (
      public.current_user_role() = 'kabag'
      and employee_id in (
        select id from public.profiles where department_id = public.current_kabag_department_id()
      )
    )
  )
  with check (
    employee_id = auth.uid()
    or public.current_user_role() = 'hrd'
    or (
      public.current_user_role() = 'kabag'
      and employee_id in (
        select id from public.profiles where department_id = public.current_kabag_department_id()
      )
    )
  );

-- Function untuk policy pengajuan (dipakai berulang)
-- leave_requests
drop policy if exists leave_select on public.leave_requests;
create policy leave_select on public.leave_requests for select to authenticated
  using (
    employee_id = auth.uid()
    or public.current_user_role() = 'hrd'
    or (
      public.current_user_role() = 'kabag'
      and employee_id in (
        select id from public.profiles where department_id = public.current_kabag_department_id()
      )
    )
  );
drop policy if exists leave_insert_own on public.leave_requests;
create policy leave_insert_own on public.leave_requests for insert to authenticated
  with check (employee_id = auth.uid());
drop policy if exists leave_update on public.leave_requests;
create policy leave_update on public.leave_requests for update to authenticated
  using (
    public.current_user_role() = 'hrd'
    or (public.current_user_role() = 'kabag' and status = 'pending_kabag' and employee_id in (
        select id from public.profiles where department_id = public.current_kabag_department_id()
      ))
    or (employee_id = auth.uid() and status = 'pending_kabag')
  )
  with check (true);

-- overtime_requests
drop policy if exists overtime_select on public.overtime_requests;
create policy overtime_select on public.overtime_requests for select to authenticated
  using (
    employee_id = auth.uid()
    or public.current_user_role() = 'hrd'
    or (
      public.current_user_role() = 'kabag'
      and employee_id in (
        select id from public.profiles where department_id = public.current_kabag_department_id()
      )
    )
  );
drop policy if exists overtime_insert_own on public.overtime_requests;
create policy overtime_insert_own on public.overtime_requests for insert to authenticated
  with check (employee_id = auth.uid());
drop policy if exists overtime_update on public.overtime_requests;
create policy overtime_update on public.overtime_requests for update to authenticated
  using (
    public.current_user_role() = 'hrd'
    or (public.current_user_role() = 'kabag' and status = 'pending_kabag' and employee_id in (
        select id from public.profiles where department_id = public.current_kabag_department_id()
      ))
    or (employee_id = auth.uid() and status = 'pending_kabag')
  )
  with check (true);

-- attendance_corrections
drop policy if exists corrections_select on public.attendance_corrections;
create policy corrections_select on public.attendance_corrections for select to authenticated
  using (
    employee_id = auth.uid()
    or public.current_user_role() = 'hrd'
    or (
      public.current_user_role() = 'kabag'
      and employee_id in (
        select id from public.profiles where department_id = public.current_kabag_department_id()
      )
    )
  );
drop policy if exists corrections_insert_own on public.attendance_corrections;
create policy corrections_insert_own on public.attendance_corrections for insert to authenticated
  with check (employee_id = auth.uid());
drop policy if exists corrections_update on public.attendance_corrections;
create policy corrections_update on public.attendance_corrections for update to authenticated
  using (
    public.current_user_role() = 'hrd'
    or (public.current_user_role() = 'kabag' and status = 'pending_kabag' and employee_id in (
        select id from public.profiles where department_id = public.current_kabag_department_id()
      ))
    or (employee_id = auth.uid() and status = 'pending_kabag')
  )
  with check (true);

-- holidays
drop policy if exists holidays_select on public.holidays;
create policy holidays_select on public.holidays for select to authenticated using (true);
drop policy if exists holidays_admin on public.holidays;
create policy holidays_admin on public.holidays for all to authenticated
  using (public.current_user_role() = 'hrd') with check (public.current_user_role() = 'hrd');

-- announcements
drop policy if exists announcements_select on public.announcements;
create policy announcements_select on public.announcements for select to authenticated
  using (
    is_active = true
    and (target_role is null or target_role = public.current_user_role())
  );
drop policy if exists announcements_admin on public.announcements;
create policy announcements_admin on public.announcements for all to authenticated
  using (public.current_user_role() = 'hrd') with check (public.current_user_role() = 'hrd');

-- ---------- STORAGE (bukti foto) ----------
-- Buat bucket "attendance-proofs" (private) di Supabase Storage.
-- Contoh policy storage:
-- create policy "auth upload proofs" on storage.objects for insert to authenticated
--   with check (bucket_id = 'attendance-proofs');
-- create policy "auth read own proofs" on storage.objects for select to authenticated
--   using (bucket_id = 'attendance-proofs');

-- ---------- SEED DATA ----------
insert into public.departments (name, code) values
  ('Umum', 'UMUM'),
  ('Keuangan', 'KEU'),
  ('Operasional', 'OPS')
on conflict (name) do nothing;

insert into public.shifts (name, start_time, end_time, late_tolerance_minutes, is_default)
select 'Shift Reguler', '08:00', '17:00', 15, true
where not exists (select 1 from public.shifts);

insert into public.office_locations (name, category, latitude, longitude, radius_meters, allow_outside)
select 'Kantor Pusat', 'pusat', -6.200000, 106.816666, 100, false
where not exists (select 1 from public.office_locations);

insert into public.holidays (holiday_date, name) values
  ('2026-01-01', 'Tahun Baru 2026'),
  ('2026-08-17', 'Hari Kemerdekaan RI'),
  ('2026-12-25', 'Hari Raya Natal')
on conflict (holiday_date) do nothing;

insert into public.announcements (title, content, target_role, is_active)
select 'Selamat datang', 'Aplikasi presensi sudah aktif. Jangan lupa presensi masuk dan pulang setiap hari kerja.', null, true
where not exists (select 1 from public.announcements);
