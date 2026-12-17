import type {
  Announcement,
  Attendance,
  BranchOperatingHour,
  Holiday,
  OfficeLocation,
  Profile,
  Shift,
  ShiftRule
} from '@/types';
import { supabase, isSupabaseEnabled } from '@/lib/supabase';
import { loadDb } from '@/lib/demoStore';
import { todayIso } from '@/lib/attendance';
import {
  ANNOUNCEMENT_COLUMNS,
  ATTENDANCE_COLUMNS,
  BRANCH_HOURS_COLUMNS,
  HOLIDAY_COLUMNS,
  OFFICE_COLUMNS,
  SHIFT_COLUMNS,
  SHIFT_RULE_COLUMNS,
  pickOfficeForProfile
} from './shared';
import { resolveShiftForProfile } from '@/lib/shift';

/* ---------------- HOME / DASHBOARD ---------------- */

export interface HomeData {
  office: OfficeLocation | null;
  shift: Shift | null;
  branchHoursToday: BranchOperatingHour | null;
  todayAttendance: Attendance | null;
  announcements: Announcement[];
  holidays: Holiday[];
  attendances: Attendance[];
}

export async function fetchHomeData(profile: Profile): Promise<HomeData> {
  const today = todayIso();

  if (isSupabaseEnabled && supabase) {
    const [officeRes, shiftRes, rulesRes, hoursRes, todayRes, annRes, holRes, attRes] = await Promise.all([
      supabase.from('office_locations').select(OFFICE_COLUMNS).eq('is_active', true).order('created_at'),
      supabase.from('shifts').select(SHIFT_COLUMNS).order('is_default', { ascending: false }),
      supabase.from('shift_rules').select(SHIFT_RULE_COLUMNS),
      supabase.from('branch_operating_hours').select(BRANCH_HOURS_COLUMNS),
      supabase
        .from('attendances')
        .select(ATTENDANCE_COLUMNS)
        .eq('employee_id', profile.id)
        .eq('attendance_date', today)
        .maybeSingle(),
      supabase
        .from('announcements')
        .select(ANNOUNCEMENT_COLUMNS)
        .eq('is_active', true)
        .or(`target_role.is.null,target_role.eq.${profile.role}`)
        .order('created_at', { ascending: false })
        .limit(5),
      supabase.from('holidays').select(HOLIDAY_COLUMNS).eq('is_active', true).order('holiday_date'),
      supabase
        .from('attendances')
        .select(ATTENDANCE_COLUMNS)
        .eq('employee_id', profile.id)
        .order('attendance_date', { ascending: false })
        .limit(60)
    ]);

    const firstError =
      officeRes.error ||
      shiftRes.error ||
      rulesRes.error ||
      hoursRes.error ||
      todayRes.error ||
      annRes.error ||
      holRes.error ||
      attRes.error;
    if (firstError) throw new Error(firstError.message);

    const office = pickOfficeForProfile(profile, (officeRes.data as OfficeLocation[]) ?? []);
    const todayDow = (new Date().getDay() + 6) % 7; // 0 = Senin ... 6 = Minggu
    const branchHours =
      ((hoursRes.data as BranchOperatingHour[]) ?? []).find(
        (h) => h.office_location_id === office?.id && h.day_of_week === todayDow
      ) ?? null;

    return {
      office,
      shift: resolveShiftForProfile(
        profile,
        (shiftRes.data as Shift[]) ?? [],
        (rulesRes.data as ShiftRule[]) ?? []
      ),
      branchHoursToday: branchHours,
      todayAttendance: (todayRes.data as Attendance | null) ?? null,
      announcements: (annRes.data as Announcement[]) ?? [],
      holidays: (holRes.data as Holiday[]) ?? [],
      attendances: (attRes.data as unknown as Attendance[]) ?? []
    };
  }

  const db = loadDb();
  const office = pickOfficeForProfile(profile, db.officeLocations);
  const todayDow = (new Date().getDay() + 6) % 7;
  const branchHours =
    db.branchOperatingHours.find(
      (h) => h.office_location_id === office?.id && h.day_of_week === todayDow
    ) ?? null;
  return {
    office,
    shift: resolveShiftForProfile(profile, db.shifts, db.shiftRules ?? []),
    branchHoursToday: branchHours,
    todayAttendance:
      db.attendances.find((a) => a.employee_id === profile.id && a.attendance_date === today) ?? null,
    announcements: db.announcements
      .filter((a) => a.is_active && (!a.target_role || a.target_role === profile.role))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 5),
    holidays: db.holidays
      .filter((h) => h.is_active)
      .sort((a, b) => a.holiday_date.localeCompare(b.holiday_date)),
    attendances: db.attendances
      .filter((a) => a.employee_id === profile.id)
      .sort((a, b) => b.attendance_date.localeCompare(a.attendance_date))
      .slice(0, 60)
  };
}
