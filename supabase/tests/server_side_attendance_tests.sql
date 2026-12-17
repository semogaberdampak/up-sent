-- ============================================================
-- Tes SQL Fase 2: integritas presensi di server
-- Jalankan di Supabase SQL Editor (STAGING) SETELAH
-- supabase/migration_server_side_attendance.sql.
--
-- Seluruh tes berjalan dalam satu transaksi dan di-ROLLBACK di akhir,
-- jadi tidak meninggalkan data uji.
--
-- Yang dibuktikan:
--   TEST 1: insert langsung ke attendances oleh karyawan ditolak.
--   TEST 2: check_in di luar radius ditolak bila allow_outside = false.
--   TEST 3: check_in di luar radius diterima dan ditandai dinas_luar bila
--           allow_outside = true.
--   TEST 4: check_in ganda ditolak.
--   TEST 5: check_out mempertahankan status dinas_luar dan early = 0.
--   TEST 6: update langsung oleh karyawan mengenai 0 baris.
--   TEST 7: check_in di dalam radius menyimpan jarak, geofence, flag mock,
--           dan late_minutes yang sama dengan helper (logika TS).
--   TEST 8: helper waktu/status SQL cocok dengan lib/attendance.ts untuk
--           beberapa kasus (termasuk detik diabaikan dan konversi UTC->WIB).
--   TEST 9: anon tidak boleh mengeksekusi check_in.
--
-- Jika ada yang gagal, akan muncul error "TEST n GAGAL: ..." dan transaksi
-- dibatalkan. Jika lulus, muncul NOTICE "PASS TEST n ...".
-- ============================================================

begin;

-- ---------- FIXTURE ----------
-- User uji (trigger handle_new_user membuat profil; kita pastikan lagi di bawah).
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  '11111111-1111-4111-8111-111111111111',
  'authenticated',
  'authenticated',
  'test-fase2@example.invalid',
  crypt('rahasia123', gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
) on conflict (id) do nothing;

insert into public.office_locations (
  id, name, category, latitude, longitude, radius_meters, allow_outside, is_active
) values (
  '22222222-2222-4222-8222-222222222222',
  'TEST Kantor Fase 2', 'pusat', -6.2, 106.816666, 100, false, true
) on conflict (id) do update
  set category = 'pusat',
      latitude = excluded.latitude,
      longitude = excluded.longitude,
      radius_meters = excluded.radius_meters,
      allow_outside = false,
      is_active = true;

insert into public.profiles (
  id, full_name, email, role, placement_type, office_location_id, is_active, leave_quota
) values (
  '11111111-1111-4111-8111-111111111111',
  'Karyawan Uji Fase 2', 'test-fase2@example.invalid', 'employee',
  'pusat', '22222222-2222-4222-8222-222222222222', true, 12
) on conflict (id) do update
  set role = 'employee',
      placement_type = 'pusat',
      office_location_id = '22222222-2222-4222-8222-222222222222',
      is_active = true;

-- Pastikan ada shift agar check_in punya jadwal.
insert into public.shifts (name, start_time, end_time, late_tolerance_minutes, is_default)
select 'TEST Shift Fase 2', '08:00', '17:00', 15, true
where not exists (select 1 from public.shifts);

delete from public.attendances
where employee_id = '11111111-1111-4111-8111-111111111111';

-- Klaim JWT untuk auth.uid() (meniru PostgREST).
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}',
  true
);

set local role authenticated;

-- ---------- TEST 1: insert langsung ditolak ----------
do $$
declare
  v_blocked boolean := false;
  v_msg text;
begin
  begin
    insert into public.attendances (employee_id, attendance_date, status)
    values ('11111111-1111-4111-8111-111111111111', public.attendance_local_date(now()), 'hadir_tepat_waktu');
  exception when others then
    v_msg := sqlerrm;
    if sqlerrm ilike '%row-level security%' or sqlerrm ilike '%permission denied%' then
      v_blocked := true;
    else
      raise;
    end if;
  end;
  if not v_blocked then
    raise exception 'TEST 1 GAGAL: insert langsung oleh karyawan tidak ditolak';
  end if;
  raise notice 'PASS TEST 1: insert langsung ditolak (%)', v_msg;
end $$;

-- ---------- TEST 2: check_in di luar radius ditolak (allow_outside = false) ----------
do $$
declare
  v_blocked boolean := false;
  v_msg text;
begin
  begin
    perform public.check_in(
      -6.3::double precision, 107.0::double precision,
      10::double precision, false, null
    );
  exception when others then
    v_msg := sqlerrm;
    if sqlerrm ilike '%di luar radius%' then
      v_blocked := true;
    else
      raise;
    end if;
  end;
  if not v_blocked then
    raise exception 'TEST 2 GAGAL: check_in di luar radius seharusnya ditolak';
  end if;
  raise notice 'PASS TEST 2: check_in di luar radius ditolak (%)', v_msg;
end $$;

-- Ubah kantor uji menjadi allow_outside = true (perlu hak pemilik tabel).
reset role;

update public.office_locations
set allow_outside = true
where id = '22222222-2222-4222-8222-222222222222';

set local role authenticated;

-- ---------- TEST 3: check_in luar radius ditandai dinas_luar ----------
do $$
declare
  v_row public.attendances%rowtype;
begin
  v_row := public.check_in(
    -6.3::double precision, 107.0::double precision,
    15::double precision, true, 'test/selfie.jpg'
  );
  if v_row.status <> 'dinas_luar' then
    raise exception 'TEST 3 GAGAL: status = %, seharusnya dinas_luar', v_row.status;
  end if;
  if v_row.check_in_geofence <> 'luar_radius' then
    raise exception 'TEST 3 GAGAL: geofence = %, seharusnya luar_radius', v_row.check_in_geofence;
  end if;
  if v_row.late_minutes <> 0 then
    raise exception 'TEST 3 GAGAL: late_minutes = %, seharusnya 0 untuk dinas luar', v_row.late_minutes;
  end if;
  if v_row.check_in_distance_m is null or v_row.check_in_distance_m <= 100 then
    raise exception 'TEST 3 GAGAL: jarak server tidak masuk akal (%)', v_row.check_in_distance_m;
  end if;
  if v_row.check_in_accuracy <> 15 then
    raise exception 'TEST 3 GAGAL: akurasi tidak tersimpan';
  end if;
  if v_row.is_mock_location is not true then
    raise exception 'TEST 3 GAGAL: flag mock tidak tersimpan';
  end if;
  if v_row.check_in_photo <> 'test/selfie.jpg' then
    raise exception 'TEST 3 GAGAL: path foto tidak tersimpan';
  end if;
  raise notice 'PASS TEST 3: check_in luar radius -> dinas_luar, jarak=% m', round(v_row.check_in_distance_m::numeric, 2);
end $$;

-- ---------- TEST 4: check_in ganda ditolak ----------
do $$
declare
  v_blocked boolean := false;
  v_msg text;
begin
  begin
    perform public.check_in(
      -6.2::double precision, 106.816666::double precision,
      10::double precision, false, null
    );
  exception when others then
    v_msg := sqlerrm;
    if sqlerrm ilike '%sudah presensi masuk%' then
      v_blocked := true;
    else
      raise;
    end if;
  end;
  if not v_blocked then
    raise exception 'TEST 4 GAGAL: check_in ganda tidak ditolak';
  end if;
  raise notice 'PASS TEST 4: check_in ganda ditolak (%)', v_msg;
end $$;

-- ---------- TEST 5: check_out mempertahankan dinas_luar ----------
do $$
declare
  v_row public.attendances%rowtype;
begin
  v_row := public.check_out(
    -6.2::double precision, 106.816666::double precision,
    10::double precision, null
  );
  if v_row.status <> 'dinas_luar' then
    raise exception 'TEST 5 GAGAL: status = %, seharusnya tetap dinas_luar', v_row.status;
  end if;
  if v_row.early_leave_minutes <> 0 then
    raise exception 'TEST 5 GAGAL: early_leave_minutes = %, seharusnya 0', v_row.early_leave_minutes;
  end if;
  if v_row.check_out_geofence <> 'dalam_radius' then
    raise exception 'TEST 5 GAGAL: check_out_geofence = %, seharusnya dalam_radius', v_row.check_out_geofence;
  end if;
  raise notice 'PASS TEST 5: check_out mempertahankan dinas_luar';
end $$;

-- ---------- TEST 6: update langsung oleh karyawan mengenai 0 baris ----------
do $$
declare
  v_rows integer;
begin
  update public.attendances
    set status = 'hadir_tepat_waktu', late_minutes = 0, check_in_at = now() - interval '5 hours'
  where employee_id = '11111111-1111-4111-8111-111111111111';
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then
    raise exception 'TEST 6 GAGAL: update langsung mengenai % baris', v_rows;
  end if;
  raise notice 'PASS TEST 6: update langsung oleh karyawan ditolak (0 baris)';
end $$;

-- ---------- TEST 7: check_in dalam radius (bersihkan presensi uji dulu) ----------
reset role;

delete from public.attendances
where employee_id = '11111111-1111-4111-8111-111111111111';

set local role authenticated;

do $$
declare
  v_row public.attendances%rowtype;
  v_shift public.shifts%rowtype;
  v_expected_late integer;
begin
  v_row := public.check_in(
    -6.2::double precision, 106.816666::double precision,
    8::double precision, true, null
  );
  if v_row.check_in_geofence <> 'dalam_radius' then
    raise exception 'TEST 7 GAGAL: geofence = %, seharusnya dalam_radius', v_row.check_in_geofence;
  end if;
  if v_row.check_in_distance_m is null or v_row.check_in_distance_m > 1 then
    raise exception 'TEST 7 GAGAL: jarak = %, seharusnya ~0', v_row.check_in_distance_m;
  end if;
  if v_row.is_mock_location is not true then
    raise exception 'TEST 7 GAGAL: flag mock tidak tersimpan';
  end if;

  -- Bandingkan late_minutes server dengan helper (logika yang sama dengan TS).
  select * into v_shift
  from public.shifts
  order by is_default desc, created_at asc
  limit 1;
  v_expected_late := public.calc_late_minutes(v_row.check_in_at, v_shift.start_time, v_shift.late_tolerance_minutes);
  if v_row.late_minutes <> v_expected_late then
    raise exception 'TEST 7 GAGAL: late_minutes = %, expected %', v_row.late_minutes, v_expected_late;
  end if;
  if v_row.status <> public.attendance_check_in_status(v_row.late_minutes, v_row.check_in_geofence) then
    raise exception 'TEST 7 GAGAL: status = % tidak cocok dengan late_minutes', v_row.status;
  end if;
  if v_row.attendance_date <> public.attendance_local_date(v_row.check_in_at) then
    raise exception 'TEST 7 GAGAL: attendance_date bukan tanggal WIB';
  end if;
  raise notice 'PASS TEST 7: check_in dalam radius, status=%, late=% menit', v_row.status, v_row.late_minutes;
end $$;

-- ---------- TEST 9 (dijalankan sebelum 8 karena butuh role anon) ----------
reset role;

set local role anon;

do $$
declare
  v_blocked boolean := false;
  v_msg text;
begin
  begin
    perform public.check_in(
      -6.2::double precision, 106.816666::double precision,
      10::double precision, false, null
    );
  exception when others then
    v_msg := sqlerrm;
    if sqlerrm ilike '%permission denied%' then
      v_blocked := true;
    else
      raise;
    end if;
  end;
  if not v_blocked then
    raise exception 'TEST 9 GAGAL: anon bisa mengeksekusi check_in';
  end if;
  raise notice 'PASS TEST 9: anon ditolak memanggil check_in (%)', v_msg;
end $$;

reset role;

-- ---------- TEST 8: kecocokan helper SQL dengan lib/attendance.ts ----------
do $$
declare
  c record;
  v_count integer := 0;
  v_late integer;
  v_early integer;
  v_status public.attendance_status;
begin
  -- calcLateMinutes: toMinutes(now) - start - tolerance, minimal 0.
  -- (detik diabaikan; 08:15:59 dengan toleransi 15 tetap 0)
  for c in
    select * from (values
      ('2026-01-05 08:00:00+07'::timestamptz, '08:00'::time, 15, 0),
      ('2026-01-05 08:15:00+07'::timestamptz, '08:00'::time, 15, 0),
      ('2026-01-05 08:15:59+07'::timestamptz, '08:00'::time, 15, 0),
      ('2026-01-05 08:16:00+07'::timestamptz, '08:00'::time, 15, 1),
      ('2026-01-05 07:59:00+07'::timestamptz, '08:00'::time, 15, 0),
      ('2026-01-05 17:00:00+07'::timestamptz, '08:00'::time, 0, 540),
      ('2026-01-05 01:16:00+00'::timestamptz, '08:00'::time, 0, 16) -- 08:16 WIB, toleransi 0
    ) as t(at, start_time, tolerance, expected)
  loop
    v_late := public.calc_late_minutes(c.at, c.start_time, c.tolerance);
    if v_late <> c.expected then
      raise exception 'TEST 8 GAGAL calc_late_minutes(% , %, %): dapat %, harusnya %',
        c.at, c.start_time, c.tolerance, v_late, c.expected;
    end if;
    v_count := v_count + 1;
  end loop;

  -- calcEarlyLeaveMinutes: end - toMinutes(now), minimal 0.
  for c in
    select * from (values
      ('2026-01-05 17:00:00+07'::timestamptz, '17:00'::time, 0),
      ('2026-01-05 16:20:00+07'::timestamptz, '17:00'::time, 40),
      ('2026-01-05 16:59:59+07'::timestamptz, '17:00'::time, 1),
      ('2026-01-05 17:01:00+07'::timestamptz, '17:00'::time, 0),
      ('2026-01-05 09:35:00+00'::timestamptz, '17:00'::time, 25) -- 16:35 WIB
    ) as t(at, end_time, expected)
  loop
    v_early := public.calc_early_leave_minutes(c.at, c.end_time);
    if v_early <> c.expected then
      raise exception 'TEST 8 GAGAL calc_early_leave_minutes(% , %): dapat %, harusnya %',
        c.at, c.end_time, v_early, c.expected;
    end if;
    v_count := v_count + 1;
  end loop;

  -- statusCheckIn
  for c in
    select * from (values
      (0, 'dalam_radius', 'hadir_tepat_waktu'),
      (1, 'dalam_radius', 'terlambat'),
      (45, 'dalam_radius', 'terlambat'),
      (0, 'luar_radius', 'dinas_luar'),
      (30, 'luar_radius', 'dinas_luar')
    ) as t(late_minutes, geofence, expected)
  loop
    v_status := public.attendance_check_in_status(c.late_minutes, c.geofence::public.geofence_status);
    if v_status::text <> c.expected then
      raise exception 'TEST 8 GAGAL attendance_check_in_status(%, %): dapat %, harusnya %',
        c.late_minutes, c.geofence, v_status, c.expected;
    end if;
    v_count := v_count + 1;
  end loop;

  -- statusCheckOut (dinas_luar dipertahankan)
  for c in
    select * from (values
      (0, 'terlambat', 'terlambat'),
      (10, 'terlambat', 'pulang_cepat'),
      (0, 'hadir_tepat_waktu', 'hadir_tepat_waktu'),
      (15, 'hadir_tepat_waktu', 'pulang_cepat'),
      (0, 'dinas_luar', 'dinas_luar'),
      (30, 'dinas_luar', 'dinas_luar')
    ) as t(early_minutes, current_status, expected)
  loop
    v_status := public.attendance_check_out_status(c.early_minutes, c.current_status::public.attendance_status);
    if v_status::text <> c.expected then
      raise exception 'TEST 8 GAGAL attendance_check_out_status(%, %): dapat %, harusnya %',
        c.early_minutes, c.current_status, v_status, c.expected;
    end if;
    v_count := v_count + 1;
  end loop;

  raise notice 'PASS TEST 8: % kasus waktu/status cocok dengan lib/attendance.ts', v_count;
end $$;

rollback;
