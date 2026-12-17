import type { Attendance, Profile } from '@/types';
import { supabase, isSupabaseEnabled } from '@/lib/supabase';
import { loadDb } from '@/lib/demoStore';
import { todayIso } from '@/lib/attendance';
import { ATTENDANCE_COLUMNS } from './shared';
import { getKabagDepartmentId } from './approval';

/* ---------------- KEHADIRAN TIM (KABAG / HRD) ---------------- */

export interface TeamMemberStatus {
  employee_id: string;
  employee_name: string;
  department_name: string;
  position?: string | null;
  attendance: Attendance | null;
}

export async function fetchTeamToday(profile: Profile): Promise<TeamMemberStatus[]> {
  const today = todayIso();

  if (isSupabaseEnabled && supabase) {
    const deptId = profile.role === 'kabag' ? await getKabagDepartmentId(profile) : null;
    let profQuery = supabase
      .from('profiles')
      .select(
        'id, full_name, department_id, position, role, is_active, department:departments!profiles_department_id_fkey(name)'
      )
      .eq('is_active', true)
      .order('full_name');
    if (deptId) profQuery = profQuery.eq('department_id', deptId);
    const [profRes, attRes] = await Promise.all([
      profQuery,
      supabase.from('attendances').select(ATTENDANCE_COLUMNS).eq('attendance_date', today)
    ]);
    const err = profRes.error || attRes.error;
    if (err) throw new Error(err.message);

    const profs =
      (profRes.data as unknown as (Profile & { department?: { name?: string } | null })[]) ?? [];
    const atts = (attRes.data as unknown as Attendance[]) ?? [];
    return profs.map((p) => ({
      employee_id: p.id,
      employee_name: p.full_name,
      department_name: p.department?.name ?? '-',
      position: p.position,
      attendance: atts.find((a) => a.employee_id === p.id) ?? null
    }));
  }

  const db = loadDb();
  const deptId = profile.role === 'kabag' ? await getKabagDepartmentId(profile) : null;
  return db.profiles
    .filter((p) => p.is_active !== false && (!deptId || p.department_id === deptId))
    .sort((a, b) => a.full_name.localeCompare(b.full_name))
    .map((p) => {
      const dept = db.departments.find((d) => d.id === p.department_id);
      return {
        employee_id: p.id,
        employee_name: p.full_name,
        department_name: dept?.name ?? '-',
        position: p.position,
        attendance: db.attendances.find((a) => a.employee_id === p.id && a.attendance_date === today) ?? null
      };
    });
}
