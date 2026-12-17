import type { Attendance, Profile } from '@/types';
import { supabase, isSupabaseEnabled } from '@/lib/supabase';
import { loadDb, type DemoDb } from '@/lib/demoStore';
import { todayIso } from '@/lib/attendance';
import { ATTENDANCE_COLUMNS, PAGE_SIZE } from './shared';

/* ---------------- REKAP HRD ---------------- */

export interface RecapRow {
  id: string;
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
