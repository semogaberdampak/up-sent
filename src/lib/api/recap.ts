import type { Attendance, AttendanceStatus, Profile } from '@/types';
import { supabase, isSupabaseEnabled } from '@/lib/supabase';
import { loadDb, saveDb, newId, type DemoDb } from '@/lib/demoStore';
import { todayIso } from '@/lib/attendance';
import { pickOfficeForProfile, ATTENDANCE_COLUMNS, PAGE_SIZE } from './shared';
import { resolveShiftForProfile } from '@/lib/shift';

/* ---------------- REKAP HRD ---------------- */

export interface RecapRow {
  id: string;
  employee_id: string;
  employee_name: string;
  department_name: string;
  attendance_date: string;
  check_in_at?: string | null;
  check_out_at?: string | null;
  status: Attendance['status'];
  late_minutes: number;
  early_leave_minutes: number;
  check_in_distance_m?: number | null;
  is_mock_location: boolean;
  note?: string | null;
}

function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split('-').map(Number);
  const start = new Date(y, m - 1, 1);
  const end = new Date(y, m, 0);
  return { start: todayIso(start), end: todayIso(end) };
}

function deptName(db: DemoDb, deptId?: string | null): string {
  return db.departments.find((d) => d.id === deptId)?.name ?? '-';
}

/**
 * Rekap presensi satu bulan, dengan pagination (page mulai 0).
 * Panggil dengan pageSize besar (mis. 10000) untuk ekspor seluruh bulan.
 */
export async function fetchRecap(
  month: string,
  departmentId?: string,
  page = 0,
  pageSize = PAGE_SIZE
): Promise<RecapRow[]> {
  const { start, end } = monthRange(month);
  const from = page * pageSize;
  const to = from + pageSize - 1;

  if (isSupabaseEnabled && supabase) {
    let employeeIds: string[] | null = null;
    if (departmentId) {
      const { data: profs, error: profErr } = await supabase
        .from('profiles')
        .select('id')
        .eq('department_id', departmentId);
      if (profErr) throw new Error(profErr.message);
      employeeIds = ((profs as { id: string }[]) ?? []).map((p) => p.id);
      if (employeeIds.length === 0) return [];
    }

    let attQuery = supabase
      .from('attendances')
      .select(ATTENDANCE_COLUMNS)
      .gte('attendance_date', start)
      .lte('attendance_date', end)
      .order('attendance_date', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to);
    if (employeeIds) attQuery = attQuery.in('employee_id', employeeIds);

    const { data: attData, error: attErr } = await attQuery;
    if (attErr) throw new Error(attErr.message);
    const atts = (attData as unknown as Attendance[]) ?? [];
    if (atts.length === 0) return [];

    const empIds = [...new Set(atts.map((a) => a.employee_id))];
    const { data: profData, error: profErr2 } = await supabase
      .from('profiles')
      .select('id, full_name, department_id, department:departments!profiles_department_id_fkey(name)')
      .in('id', empIds);
    if (profErr2) throw new Error(profErr2.message);
    const pmap = new Map(
      ((profData as unknown as (Profile & { department?: { name?: string } | null })[]) ?? []).map((p) => [p.id, p])
    );

    return atts.map((a) => {
      const p = pmap.get(a.employee_id);
      return {
        id: a.id,
        employee_id: a.employee_id,
        employee_name: p?.full_name ?? 'Karyawan',
        department_name: p?.department?.name ?? '-',
        attendance_date: a.attendance_date,
        check_in_at: a.check_in_at,
        check_out_at: a.check_out_at,
        status: a.status,
        late_minutes: a.late_minutes,
        early_leave_minutes: a.early_leave_minutes,
        check_in_distance_m: a.check_in_distance_m,
        is_mock_location: a.is_mock_location,
        note: a.note
      };
    });
  }

  const db = loadDb();
  return db.attendances
    .filter((a) => a.attendance_date >= start && a.attendance_date <= end)
    .filter((a) => {
      if (!departmentId) return true;
      const p = db.profiles.find((x) => x.id === a.employee_id);
      return p?.department_id === departmentId;
    })
    .sort((a, b) => b.attendance_date.localeCompare(a.attendance_date))
    .slice(from, from + pageSize)
    .map((a) => {
      const p = db.profiles.find((x) => x.id === a.employee_id);
      return {
        id: a.id,
        employee_id: a.employee_id,
        employee_name: p?.full_name ?? 'Karyawan',
        department_name: deptName(db, p?.department_id),
        attendance_date: a.attendance_date,
        check_in_at: a.check_in_at,
        check_out_at: a.check_out_at,
        status: a.status,
        late_minutes: a.late_minutes,
        early_leave_minutes: a.early_leave_minutes,
        check_in_distance_m: a.check_in_distance_m,
        is_mock_location: a.is_mock_location,
        note: a.note
      };
    });
}

/* ---------------- CRUD REKAP (KHUSUS HRD) ---------------- */

export interface RecapAttendanceInput {
  id?: string;
  employee_id: string;
  attendance_date: string;
  check_in_at: string | null;
  check_out_at: string | null;
  status: AttendanceStatus;
  late_minutes: number;
  early_leave_minutes: number;
  note: string | null;
}

function validateRecapInput(input: RecapAttendanceInput): void {
  if (!input.employee_id) throw new Error('Pilih karyawan.');
  if (!input.attendance_date) throw new Error('Tanggal presensi wajib diisi.');
  if (input.check_in_at && input.check_out_at && new Date(input.check_out_at) < new Date(input.check_in_at)) {
    throw new Error('Jam pulang tidak boleh sebelum jam masuk.');
  }
  if (input.late_minutes < 0 || input.early_leave_minutes < 0) {
    throw new Error('Menit terlambat/pulang cepat tidak boleh negatif.');
  }
}

export async function saveRecapAttendance(input: RecapAttendanceInput): Promise<void> {
  validateRecapInput(input);

  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.rpc('hrd_save_attendance', {
      p_id: input.id ?? null,
      p_employee_id: input.employee_id,
      p_attendance_date: input.attendance_date,
      p_check_in_at: input.check_in_at,
      p_check_out_at: input.check_out_at,
      p_status: input.status,
      p_late_minutes: input.late_minutes,
      p_early_leave_minutes: input.early_leave_minutes,
      p_note: input.note
    });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDb();
  const profile = db.profiles.find((p) => p.id === input.employee_id);
  if (!profile) throw new Error('Karyawan tidak ditemukan.');
  const office = pickOfficeForProfile(profile, db.officeLocations);
  const shift = resolveShiftForProfile(profile, db.shifts, db.shiftRules ?? []);

  const duplicate = db.attendances.some(
    (a) =>
      a.id !== input.id &&
      a.employee_id === input.employee_id &&
      a.attendance_date === input.attendance_date
  );
  if (duplicate) throw new Error('Presensi karyawan pada tanggal itu sudah ada.');

  if (input.id) {
    const idx = db.attendances.findIndex((a) => a.id === input.id);
    if (idx < 0) throw new Error('Data presensi tidak ditemukan.');
    db.attendances[idx] = {
      ...db.attendances[idx],
      employee_id: input.employee_id,
      attendance_date: input.attendance_date,
      check_in_at: input.check_in_at,
      check_out_at: input.check_out_at,
      status: input.status,
      late_minutes: input.late_minutes,
      early_leave_minutes: input.early_leave_minutes,
      note: input.note
    };
    saveDb(db);
    return;
  }

  const record: Attendance = {
    id: newId('att'),
    employee_id: input.employee_id,
    shift_id: shift?.id ?? null,
    office_location_id: office?.id ?? null,
    attendance_date: input.attendance_date,
    check_in_at: input.check_in_at,
    check_out_at: input.check_out_at,
    status: input.status,
    check_in_geofence: 'dalam_radius',
    late_minutes: input.late_minutes,
    early_leave_minutes: input.early_leave_minutes,
    is_mock_location: false,
    note: input.note
  };
  db.attendances.push(record);
  saveDb(db);
}

export async function deleteRecapAttendance(id: string): Promise<void> {
  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.rpc('hrd_delete_attendance', { p_id: id });
    if (error) throw new Error(error.message);
    return;
  }
  const db = loadDb();
  const before = db.attendances.length;
  db.attendances = db.attendances.filter((a) => a.id !== id);
  if (db.attendances.length === before) throw new Error('Data presensi tidak ditemukan.');
  saveDb(db);
}
