import type { OfficeLocation, Profile } from '@/types';
import { isSupabaseEnabled } from '@/lib/supabase';
import type { DemoDb } from '@/lib/demoStore';

export const DEMO_MODE = !isSupabaseEnabled;

/** Ukuran halaman untuk pagination "muat lebih banyak". */
export const PAGE_SIZE = 20;

/* ---------------- DAFTAR KOLOM EKSPLISIT (BUKAN select('*')) ---------------- */

export const ATTENDANCE_COLUMNS =
  'id, employee_id, shift_id, office_location_id, attendance_date, check_in_at, check_out_at, ' +
  'check_in_lat, check_in_lon, check_in_accuracy, check_in_distance_m, ' +
  'check_out_lat, check_out_lon, check_out_accuracy, check_out_distance_m, ' +
  'check_in_photo, check_out_photo, status, check_in_geofence, check_out_geofence, ' +
  'late_minutes, early_leave_minutes, is_mock_location, note';

export const OFFICE_COLUMNS = 'id, name, category, latitude, longitude, radius_meters, allow_outside, is_active';
export const SHIFT_COLUMNS = 'id, name, start_time, end_time, late_tolerance_minutes, is_default';
export const BRANCH_HOURS_COLUMNS = 'id, office_location_id, day_of_week, is_closed, open_time, close_time';
export const HOLIDAY_COLUMNS = 'id, holiday_date, name, is_active';
export const ANNOUNCEMENT_COLUMNS = 'id, title, content, target_role, is_active, created_at';

export const SHIFT_RULE_COLUMNS = 'id, shift_id, department_id, section, position, updated_at';

export const PROFILE_COLUMNS =
  'id, full_name, email, role, department_id, section, placement_type, office_location_id, position, phone, leave_quota, is_active';

export const PROFILE_SELECT =
  `${PROFILE_COLUMNS}, ` +
  'department:departments!profiles_department_id_fkey(id, name, code, kabag_id), ' +
  `office_location:office_locations!profiles_office_location_id_fkey(${OFFICE_COLUMNS})`;

export const LEAVE_COLUMNS =
  'id, employee_id, leave_type, start_date, end_date, half_day, total_days, reason, attachment_url, ' +
  'status, rejection_reason, kabag_reviewed_at, hrd_reviewed_at, created_at';

export const OVERTIME_COLUMNS =
  'id, employee_id, work_date, start_time, end_time, duration_minutes, description, attachment_url, ' +
  'status, rejection_reason, created_at';

export const CORRECTION_COLUMNS =
  'id, employee_id, attendance_id, correction_type, correction_date, corrected_time, reason, attachment_url, ' +
  'status, rejection_reason, created_at';

export function withDepartment(profile: Profile, db: DemoDb): Profile {
  const department = db.departments.find((d) => d.id === profile.department_id) ?? null;
  const office_location = db.officeLocations.find((o) => o.id === profile.office_location_id) ?? null;
  return {
    ...profile,
    placement_type: profile.placement_type ?? 'pusat',
    office_location_id: profile.office_location_id ?? null,
    department,
    office_location
  };
}

export function pickOfficeForProfile(profile: Profile, offices: OfficeLocation[]): OfficeLocation | null {
  const active = offices.filter((o) => o.is_active);
  return (
    active.find((o) => o.id === profile.office_location_id) ??
    active.find((o) => o.category === (profile.placement_type ?? 'pusat')) ??
    active[0] ??
    null
  );
}
