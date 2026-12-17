-- ============================================================
-- FASE 2: Integritas presensi di server
-- - Waktu, jarak, geofence, status terlambat/pulang cepat dihitung server.
-- - Karyawan tidak bisa insert/update langsung ke attendances.
-- - RPC check_in / check_out (security definer, search_path terkunci).
-- Idempoten. Jalankan di Supabase SQL Editor (staging dulu).
-- ============================================================
--
-- Catatan zona waktu:
-- Skema belum punya kolom zona waktu per kantor. Sebelumnya klien memakai jam
-- perangkat. Migrasi ini memakai satu zona waktu tetap: Asia/Jakarta (WIB).
-- Jika kantor di zona lain (WITA/WIT), ganti konstanta pada fungsi
-- attendance_timezone() di bawah (atau tambahkan kolom di office_locations
-- dan baca di fungsi tersebut).
--
-- Catatan Haversine:
-- Memakai fungsi SQL sendiri, bukan ekstensi earthdistance/cube, karena:
-- 1) rumus dan radius bumi (6.371.000 m) sama persis dengan
--    src/lib/haversine.ts sehingga hasil klien dan server tidak berbeda;
-- 2) tidak perlu memasang ekstensi tambahan (hak superuser di staging/prod).
-- earthdistance memakai radius bumi berbeda dan operator earth_box yang
-- hanya untuk indeks, jadi tidak cocok untuk kecocokan angka.

-- ---------- ZONA WAKTU & HITUNGAN WAKTU (PURE FUNCTIONS) ----------

create or replace function public.attendance_timezone()
returns text
language sql immutable
set search_path = public, pg_temp
as $$
  select 'Asia/Jakarta'::text;
$$;

-- Menit sejak 00:00 di zona waktu kantor (detik diabaikan, sama dengan toMinutes() di TS).
create or replace function public.attendance_local_minutes(p_at timestamptz)
returns integer
language sql stable
set search_path = public, pg_temp
as $$
  select (extract(hour from (p_at at time zone public.attendance_timezone()))::integer * 60
        + extract(minute from (p_at at time zone public.attendance_timezone()))::integer);
$$;

-- Tanggal lokal kantor dari sebuah timestamptz.
create or replace function public.attendance_local_date(p_at timestamptz)
returns date
language sql stable
set search_path = public, pg_temp
as $$
  select (p_at at time zone public.attendance_timezone())::date;
$$;

-- Sama dengan calcLateMinutes(now, shift) di src/lib/attendance.ts.
create or replace function public.calc_late_minutes(
  p_at timestamptz,
  p_start_time time,
  p_tolerance_minutes integer
)
returns integer
language sql stable
set search_path = public, pg_temp
as $$
  select greatest(
    0,
    public.attendance_local_minutes(p_at)
      - (extract(hour from p_start_time)::integer * 60 + extract(minute from p_start_time)::integer)
      - coalesce(p_tolerance_minutes, 0)
  );
$$;

-- Sama dengan calcEarlyLeaveMinutes(now, shift) di src/lib/attendance.ts.
create or replace function public.calc_early_leave_minutes(
  p_at timestamptz,
  p_end_time time
)
returns integer
language sql stable
set search_path = public, pg_temp
as $$
  select greatest(
    0,
    (extract(hour from p_end_time)::integer * 60 + extract(minute from p_end_time)::integer)
      - public.attendance_local_minutes(p_at)
  );
$$;

-- Sama dengan statusCheckIn() di src/lib/attendance.ts.
create or replace function public.attendance_check_in_status(
  p_late_minutes integer,
  p_geofence public.geofence_status
)
returns public.attendance_status
language sql immutable
set search_path = public, pg_temp
as $$
  select case
    when p_geofence = 'luar_radius' then 'dinas_luar'::public.attendance_status
    when coalesce(p_late_minutes, 0) > 0 then 'terlambat'::public.attendance_status
    else 'hadir_tepat_waktu'::public.attendance_status
  end;
$$;

-- Sama dengan statusCheckOut() di src/lib/attendance.ts (dinas_luar dipertahankan).
create or replace function public.attendance_check_out_status(
  p_early_minutes integer,
  p_current public.attendance_status
)
returns public.attendance_status
language sql immutable
set search_path = public, pg_temp
as $$
  select case
    when p_current = 'dinas_luar' then 'dinas_luar'::public.attendance_status
    when coalesce(p_early_minutes, 0) > 0 then 'pulang_cepat'::public.attendance_status
    else p_current
  end;
$$;

-- Jarak dua titik GPS dalam meter. Rumus dan radius sama dengan src/lib/haversine.ts.
create or replace function public.haversine_meters(
  lat1 double precision,
  lon1 double precision,
  lat2 double precision,
  lon2 double precision
)
returns double precision
language sql immutable
set search_path = public, pg_temp
as $$
  select 2 * 6371000 * asin(least(1::double precision, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2)
  )));
$$;

-- ---------- HELPER INTERNAL: PILIH KANTOR/SHIFT/JAM ----------
-- Logika sama dengan pickOfficeForProfile() di src/lib/api.ts dan
-- effectiveShift di AbsenPanel.tsx.

-- Pilih kantor aktif untuk profil: office_location_id -> kategori placement_type -> aktif pertama.
-- Dipakai oleh check_in/check_out (internal, bukan RPC publik).
create or replace function public.attendance_pick_office(p_profile public.profiles)
returns public.office_locations
language plpgsql stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_office public.office_locations%rowtype;
begin
  if p_profile.office_location_id is not null then
    select * into v_office
    from public.office_locations
    where id = p_profile.office_location_id and is_active = true
    limit 1;
  end if;

  if v_office.id is null then
    select * into v_office
    from public.office_locations
    where is_active = true
      and category = coalesce(p_profile.placement_type, 'pusat')
    order by created_at
    limit 1;
  end if;

  if v_office.id is null then
    select * into v_office
    from public.office_locations
    where is_active = true
    order by created_at
    limit 1;
  end if;

  return v_office;
end $$;

-- ---------- RPC CHECK-IN ----------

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

  select * into v_shift
  from public.shifts
  order by is_default desc, created_at asc
  limit 1;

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

-- ---------- RPC CHECK-OUT ----------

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

  -- Shift: pakai shift yang tersimpan di presensi, fallback ke shift default.
  if v_att.shift_id is not null then
    select * into v_shift from public.shifts where id = v_att.shift_id limit 1;
  end if;
  if v_shift.id is null then
    select * into v_shift
    from public.shifts
    order by is_default desc, created_at asc
    limit 1;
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

-- ---------- CABUT INSERT/UPDATE LANGSUNG KARYAWAN ----------

-- Karyawan tidak boleh insert presensi sendiri lagi (hanya lewat RPC check_in).
drop policy if exists attendances_insert_own on public.attendances;

-- Update langsung hanya untuk HRD dan KABAG (lingkup KABAG tetap seperti sebelumnya).
drop policy if exists attendances_update on public.attendances;
create policy attendances_update on public.attendances for update to authenticated
  using (
    public.current_user_role() = 'hrd'
    or (
      public.current_user_role() = 'kabag'
      and employee_id in (
        select id from public.profiles
        where department_id = public.current_kabag_department_id()
      )
    )
  )
  with check (
    public.current_user_role() = 'hrd'
    or (
      public.current_user_role() = 'kabag'
      and employee_id in (
        select id from public.profiles
        where department_id = public.current_kabag_department_id()
      )
    )
  );

-- Lapis kedua di level hak tabel (RLS sudah memblokir, ini pengaman tambahan).
revoke insert, delete, truncate on table public.attendances from anon, authenticated;
revoke update on table public.attendances from anon;

-- Catatan: trigger apply_attendance_correction (SECURITY DEFINER, lihat schema.sql)
-- tetap bisa menulis ke attendances saat koreksi disetujui HRD/KABAG lewat
-- review_request, karena berjalan dengan hak pemilik fungsi (postgres).

-- ---------- HAK EXECUTE RPC ----------

revoke all on function public.check_in(double precision, double precision, double precision, boolean, text) from public, anon;
grant execute on function public.check_in(double precision, double precision, double precision, boolean, text) to authenticated;

revoke all on function public.check_out(double precision, double precision, double precision, text) from public, anon;
grant execute on function public.check_out(double precision, double precision, double precision, text) to authenticated;

-- Helper murni: bukan untuk anon. Boleh dibaca authenticated (tanpa efek samping).
revoke all on function public.haversine_meters(double precision, double precision, double precision, double precision) from public, anon;
grant execute on function public.haversine_meters(double precision, double precision, double precision, double precision) to authenticated;

revoke all on function public.attendance_timezone() from public, anon;
grant execute on function public.attendance_timezone() to authenticated;

revoke all on function public.attendance_local_minutes(timestamptz) from public, anon;
grant execute on function public.attendance_local_minutes(timestamptz) to authenticated;

revoke all on function public.attendance_local_date(timestamptz) from public, anon;
grant execute on function public.attendance_local_date(timestamptz) to authenticated;

revoke all on function public.calc_late_minutes(timestamptz, time, integer) from public, anon;
grant execute on function public.calc_late_minutes(timestamptz, time, integer) to authenticated;

revoke all on function public.calc_early_leave_minutes(timestamptz, time) from public, anon;
grant execute on function public.calc_early_leave_minutes(timestamptz, time) to authenticated;

revoke all on function public.attendance_check_in_status(integer, public.geofence_status) from public, anon;
grant execute on function public.attendance_check_in_status(integer, public.geofence_status) to authenticated;

revoke all on function public.attendance_check_out_status(integer, public.attendance_status) from public, anon;
grant execute on function public.attendance_check_out_status(integer, public.attendance_status) to authenticated;

revoke all on function public.attendance_pick_office(public.profiles) from public, anon, authenticated;
