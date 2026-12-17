-- ============================================================
-- Migrasi: Profil realtime, CRUD rekap HRD, dan alokasi shift otomatis
-- Idempoten: aman dijalankan ulang. Jalankan manual di Supabase SQL Editor (staging dulu).
--
-- Isi:
-- 1. Kolom profiles.section (bagian).
-- 2. Tabel shift_rules: aturan shift berdasarkan divisi, bagian, jabatan.
-- 3. Fungsi attendance_pick_shift() dan pemakaiannya di RPC check_in/check_out.
-- 4. RPC HRD hrd_save_attendance / hrd_delete_attendance (CRUD rekap).
-- 5. Realtime untuk tabel profiles (perubahan profil langsung tampil di perangkat karyawan).
-- ============================================================

-- ---------- 1. KOLOM BAGIAN ----------
alter table public.profiles
  add column if not exists section text;

-- ---------- 2. ATURAN ALOKASI SHIFT ----------
create table if not exists public.shift_rules (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references public.shifts(id) on delete cascade,
  department_id uuid references public.departments(id) on delete cascade,
  section text,
  position text,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_shift_rules_shift on public.shift_rules (shift_id);
create index if not exists idx_shift_rules_department on public.shift_rules (department_id);

drop trigger if exists trg_shift_rules_updated on public.shift_rules;
create trigger trg_shift_rules_updated before update on public.shift_rules
  for each row execute function public.set_updated_at();

alter table public.shift_rules enable row level security;

drop policy if exists shift_rules_select on public.shift_rules;
create policy shift_rules_select on public.shift_rules for select to authenticated using (true);

drop policy if exists shift_rules_admin on public.shift_rules;
create policy shift_rules_admin on public.shift_rules for all to authenticated
  using (public.current_user_role() = 'hrd') with check (public.current_user_role() = 'hrd');

-- ---------- 3. PEMILIH SHIFT OTOMATIS ----------
-- Aturan paling spesifik menang (jumlah kriteria terisi terbanyak), lalu aturan terbaru.
-- Tanpa aturan yang cocok -> shift default. Logika sama dengan resolveShiftForProfile() di klien.
create or replace function public.attendance_pick_shift(p_profile public.profiles)
returns public.shifts
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_shift public.shifts%rowtype;
begin
  select s.* into v_shift
  from public.shift_rules r
  join public.shifts s on s.id = r.shift_id
  where (r.department_id is null or r.department_id = p_profile.department_id)
    and (r.section is null
         or lower(btrim(r.section)) = lower(btrim(coalesce(p_profile.section, ''))))
    and (r.position is null
         or lower(btrim(r.position)) = lower(btrim(coalesce(p_profile.position, ''))))
  order by ((r.department_id is not null)::integer
          + (r.section is not null)::integer
          + (r.position is not null)::integer) desc,
           r.updated_at desc,
           r.created_at asc
  limit 1;

  if v_shift.id is null then
    select * into v_shift
    from public.shifts
    order by is_default desc, created_at asc
    limit 1;
  end if;

  return v_shift;
end $$;

revoke all on function public.attendance_pick_shift(public.profiles) from public, anon, authenticated;

-- ---------- RPC CHECK-IN (pakai shift otomatis) ----------
create or replace function public.check_in(
  p_lat double precision,
  p_lon double precision,
  p_accuracy double precision default null,
  p_is_mock boolean default false,
  p_photo text default null
)
returns public.attendances
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_profile public.profiles%rowtype;
  v_office public.office_locations%rowtype;
  v_shift public.shifts%rowtype;
  v_hours public.branch_operating_hours%rowtype;
  v_existing public.attendances%rowtype;
  v_row public.attendances%rowtype;
  v_local timestamp;
  v_date date;
  v_dow integer;
  v_start time;
  v_end time;
  v_distance double precision;
  v_geofence public.geofence_status;
  v_late integer := 0;
  v_status public.attendance_status;
  v_exists boolean := false;
begin
  if v_uid is null then
    raise exception 'Sesi login tidak ditemukan.';
  end if;
  if p_lat is null or p_lon is null then
    raise exception 'Koordinat GPS wajib diisi.';
  end if;
  if p_lat < -90 or p_lat > 90 or p_lon < -180 or p_lon > 180 then
    raise exception 'Koordinat GPS tidak valid.';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found then
    raise exception 'Profil tidak ditemukan.';
  end if;
  if v_profile.is_active = false then
    raise exception 'Akun tidak aktif.';
  end if;

  v_office := public.attendance_pick_office(v_profile);
  if v_office.id is null then
    raise exception 'Lokasi kantor belum diatur.';
  end if;

  v_local := v_now at time zone public.attendance_timezone();
  v_date := v_local::date;
  -- 0 = Senin ... 6 = Minggu (sama dengan (getDay() + 6) % 7 di klien).
  v_dow := (extract(dow from v_local)::integer + 6) % 7;

  -- Shift otomatis: divisi, bagian, jabatan -> fallback shift default.
  v_shift := public.attendance_pick_shift(v_profile);

  if v_office.category = 'cabang' then
    select * into v_hours
    from public.branch_operating_hours
    where office_location_id = v_office.id and day_of_week = v_dow
    limit 1;
  end if;

  if v_hours.id is not null and v_hours.is_closed then
    raise exception 'Cabang tutup hari ini.';
  end if;

  if v_hours.id is not null
     and v_hours.is_closed = false
     and v_hours.open_time is not null
     and v_hours.close_time is not null then
    v_start := v_hours.open_time;
    v_end := v_hours.close_time;
  elsif v_shift.id is not null then
    v_start := v_shift.start_time;
    v_end := v_shift.end_time;
  else
    raise exception 'Shift belum diatur.';
  end if;

  v_distance := public.haversine_meters(p_lat, p_lon, v_office.latitude, v_office.longitude);
  v_geofence := case
    when v_distance <= v_office.radius_meters then 'dalam_radius'::public.geofence_status
    else 'luar_radius'::public.geofence_status
  end;
  if v_geofence = 'luar_radius' and v_office.allow_outside = false then
    raise exception 'Anda berada di luar radius kantor. Presensi diblokir.';
  end if;

  select * into v_existing
  from public.attendances
  where employee_id = v_uid and attendance_date = v_date
  for update;
  v_exists := found;

  if v_exists and v_existing.check_in_at is not null then
    raise exception 'Anda sudah presensi masuk hari ini.';
  end if;

  if v_geofence = 'luar_radius' then
    v_late := 0;
  else
    v_late := public.calc_late_minutes(v_now, v_start, coalesce(v_shift.late_tolerance_minutes, 0));
  end if;
  v_status := public.attendance_check_in_status(v_late, v_geofence);

  if v_exists then
    update public.attendances
    set shift_id = v_shift.id,
        office_location_id = v_office.id,
        check_in_at = v_now,
        check_in_lat = p_lat,
        check_in_lon = p_lon,
        check_in_accuracy = p_accuracy,
        check_in_distance_m = v_distance,
        check_in_photo = p_photo,
        status = v_status,
        check_in_geofence = v_geofence,
        late_minutes = v_late,
        is_mock_location = coalesce(p_is_mock, false)
    where id = v_existing.id
    returning * into v_row;
  else
    insert into public.attendances (
      employee_id,
      shift_id,
      office_location_id,
      attendance_date,
      check_in_at,
      check_in_lat,
      check_in_lon,
      check_in_accuracy,
      check_in_distance_m,
      check_in_photo,
      status,
      check_in_geofence,
      late_minutes,
      is_mock_location
    ) values (
      v_uid,
      v_shift.id,
      v_office.id,
      v_date,
      v_now,
      p_lat,
      p_lon,
      p_accuracy,
      v_distance,
      p_photo,
      v_status,
      v_geofence,
      v_late,
      coalesce(p_is_mock, false)
    )
    returning * into v_row;
  end if;

  return v_row;
end $$;

-- ---------- RPC CHECK-OUT (fallback shift otomatis) ----------
create or replace function public.check_out(
  p_lat double precision,
  p_lon double precision,
  p_accuracy double precision default null,
  p_photo text default null
)
returns public.attendances
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_profile public.profiles%rowtype;
  v_office public.office_locations%rowtype;
  v_shift public.shifts%rowtype;
  v_hours public.branch_operating_hours%rowtype;
  v_att public.attendances%rowtype;
  v_row public.attendances%rowtype;
  v_local timestamp;
  v_date date;
  v_dow integer;
  v_start time;
  v_end time;
  v_distance double precision;
  v_geofence public.geofence_status;
  v_early integer := 0;
  v_status public.attendance_status;
begin
  if v_uid is null then
    raise exception 'Sesi login tidak ditemukan.';
  end if;
  if p_lat is null or p_lon is null then
    raise exception 'Koordinat GPS wajib diisi.';
  end if;
  if p_lat < -90 or p_lat > 90 or p_lon < -180 or p_lon > 180 then
    raise exception 'Koordinat GPS tidak valid.';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found then
    raise exception 'Profil tidak ditemukan.';
  end if;
  if v_profile.is_active = false then
    raise exception 'Akun tidak aktif.';
  end if;

  v_local := v_now at time zone public.attendance_timezone();
  v_date := v_local::date;
  v_dow := (extract(dow from v_local)::integer + 6) % 7;

  select * into v_att
  from public.attendances
  where employee_id = v_uid and attendance_date = v_date
  for update;

  if not found or v_att.check_in_at is null then
    raise exception 'Belum ada presensi masuk hari ini.';
  end if;
  if v_att.check_out_at is not null then
    raise exception 'Anda sudah presensi pulang hari ini.';
  end if;

  -- Kantor: pakai kantor yang tersimpan di presensi hari ini, fallback ke aturan profil.
  if v_att.office_location_id is not null then
    select * into v_office
    from public.office_locations
    where id = v_att.office_location_id
    limit 1;
  end if;
  if v_office.id is null then
    v_office := public.attendance_pick_office(v_profile);
  end if;
  if v_office.id is null then
    raise exception 'Lokasi kantor belum diatur.';
  end if;

  -- Shift: pakai shift yang tersimpan di presensi, fallback ke shift otomatis.
  if v_att.shift_id is not null then
    select * into v_shift from public.shifts where id = v_att.shift_id limit 1;
  end if;
  if v_shift.id is null then
    v_shift := public.attendance_pick_shift(v_profile);
  end if;

  if v_office.category = 'cabang' then
    select * into v_hours
    from public.branch_operating_hours
    where office_location_id = v_office.id and day_of_week = v_dow
    limit 1;
  end if;

  if v_hours.id is not null and v_hours.is_closed then
    raise exception 'Cabang tutup hari ini.';
  end if;

  if v_hours.id is not null
     and v_hours.is_closed = false
     and v_hours.open_time is not null
     and v_hours.close_time is not null then
    v_start := v_hours.open_time;
    v_end := v_hours.close_time;
  elsif v_shift.id is not null then
    v_start := v_shift.start_time;
    v_end := v_shift.end_time;
  else
    raise exception 'Shift belum diatur.';
  end if;

  v_distance := public.haversine_meters(p_lat, p_lon, v_office.latitude, v_office.longitude);
  v_geofence := case
    when v_distance <= v_office.radius_meters then 'dalam_radius'::public.geofence_status
    else 'luar_radius'::public.geofence_status
  end;
  if v_geofence = 'luar_radius' and v_office.allow_outside = false then
    raise exception 'Anda berada di luar radius kantor. Presensi diblokir.';
  end if;

  if v_att.status = 'dinas_luar' then
    v_early := 0;
  else
    v_early := public.calc_early_leave_minutes(v_now, v_end);
  end if;
  v_status := public.attendance_check_out_status(v_early, v_att.status);

  update public.attendances
  set check_out_at = v_now,
      check_out_lat = p_lat,
      check_out_lon = p_lon,
      check_out_accuracy = p_accuracy,
      check_out_distance_m = v_distance,
      check_out_photo = p_photo,
      check_out_geofence = v_geofence,
      status = v_status,
      early_leave_minutes = v_early
  where id = v_att.id
  returning * into v_row;

  return v_row;
end $$;

revoke all on function public.check_in(double precision, double precision, double precision, boolean, text) from public, anon;
grant execute on function public.check_in(double precision, double precision, double precision, boolean, text) to authenticated;

revoke all on function public.check_out(double precision, double precision, double precision, text) from public, anon;
grant execute on function public.check_out(double precision, double precision, double precision, text) to authenticated;

-- ---------- 4. CRUD REKAP PRESENSI OLEH HRD ----------
-- Insert/delete langsung ke attendances dicabut di migrasi Fase 2,
-- jadi HRD memakai RPC SECURITY DEFINER dengan pemeriksaan peran di dalam fungsi.
create or replace function public.hrd_save_attendance(
  p_id uuid,
  p_employee_id uuid,
  p_attendance_date date,
  p_check_in_at timestamptz,
  p_check_out_at timestamptz,
  p_status public.attendance_status,
  p_late_minutes integer default 0,
  p_early_leave_minutes integer default 0,
  p_note text default null
)
returns public.attendances
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_profile public.profiles%rowtype;
  v_office public.office_locations%rowtype;
  v_shift public.shifts%rowtype;
  v_row public.attendances%rowtype;
begin
  if public.current_user_role() is distinct from 'hrd' then
    raise exception 'Hanya HRD yang dapat mengubah rekap presensi.';
  end if;
  if p_employee_id is null or p_attendance_date is null then
    raise exception 'Karyawan dan tanggal wajib diisi.';
  end if;
  if coalesce(p_late_minutes, 0) < 0 or coalesce(p_early_leave_minutes, 0) < 0 then
    raise exception 'Menit terlambat/pulang cepat tidak boleh negatif.';
  end if;
  if p_check_in_at is not null and p_check_out_at is not null and p_check_out_at < p_check_in_at then
    raise exception 'Jam pulang tidak boleh sebelum jam masuk.';
  end if;

  select * into v_profile from public.profiles where id = p_employee_id;
  if not found then
    raise exception 'Karyawan tidak ditemukan.';
  end if;

  p_status := coalesce(p_status, 'hadir_tepat_waktu'::public.attendance_status);

  if p_id is not null then
    update public.attendances
    set employee_id = p_employee_id,
        attendance_date = p_attendance_date,
        check_in_at = p_check_in_at,
        check_out_at = p_check_out_at,
        status = p_status,
        late_minutes = coalesce(p_late_minutes, 0),
        early_leave_minutes = coalesce(p_early_leave_minutes, 0),
        note = p_note
    where id = p_id
    returning * into v_row;
    if v_row.id is null then
      raise exception 'Data presensi tidak ditemukan.';
    end if;
    return v_row;
  end if;

  v_office := public.attendance_pick_office(v_profile);
  v_shift := public.attendance_pick_shift(v_profile);

  insert into public.attendances (
    employee_id,
    shift_id,
    office_location_id,
    attendance_date,
    check_in_at,
    check_out_at,
    status,
    check_in_geofence,
    late_minutes,
    early_leave_minutes,
    note
  ) values (
    p_employee_id,
    v_shift.id,
    v_office.id,
    p_attendance_date,
    p_check_in_at,
    p_check_out_at,
    p_status,
    'dalam_radius'::public.geofence_status,
    coalesce(p_late_minutes, 0),
    coalesce(p_early_leave_minutes, 0),
    p_note
  )
  returning * into v_row;

  return v_row;
exception
  when unique_violation then
    raise exception 'Presensi karyawan pada tanggal itu sudah ada.';
end $$;

create or replace function public.hrd_delete_attendance(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer := 0;
begin
  if public.current_user_role() is distinct from 'hrd' then
    raise exception 'Hanya HRD yang dapat menghapus rekap presensi.';
  end if;
  delete from public.attendances where id = p_id;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'Data presensi tidak ditemukan.';
  end if;
end $$;

revoke all on function public.hrd_save_attendance(uuid, uuid, date, timestamptz, timestamptz, public.attendance_status, integer, integer, text) from public, anon;
grant execute on function public.hrd_save_attendance(uuid, uuid, date, timestamptz, timestamptz, public.attendance_status, integer, integer, text) to authenticated;

revoke all on function public.hrd_delete_attendance(uuid) from public, anon;
grant execute on function public.hrd_delete_attendance(uuid) to authenticated;

-- ---------- 5. REALTIME PROFIL ----------
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'profiles'
  ) then
    alter publication supabase_realtime add table public.profiles;
  end if;
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'shift_rules'
  ) then
    alter publication supabase_realtime add table public.shift_rules;
  end if;
end $$;
