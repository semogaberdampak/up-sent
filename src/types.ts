export type Role = 'employee' | 'kabag' | 'hrd';

export type PlacementType = 'pusat' | 'cabang';

export type AttendanceStatus =
  | 'hadir_tepat_waktu'
  | 'terlambat'
  | 'pulang_cepat'
  | 'alpha'
  | 'dinas_luar';

export type GeofenceStatus = 'dalam_radius' | 'luar_radius' | 'gps_missing';

export type RequestStatus = 'pending_kabag' | 'pending_hrd' | 'approved' | 'rejected';

export type LeaveType =
  | 'cuti_tahunan'
  | 'cuti_sakit'
  | 'cuti_melahirkan'
  | 'cuti_khusus'
  | 'izin_terlambat'
  | 'izin_pulang_awal'
  | 'izin_keperluan';

export interface Department {
  id: string;
  name: string;
  code?: string | null;
  kabag_id?: string | null;
}

export interface Profile {
  id: string;
  full_name: string;
  email?: string | null;
  role: Role;
  department_id?: string | null;
  section?: string | null;
  placement_type?: PlacementType;
  office_location_id?: string | null;
  position?: string | null;
  phone?: string | null;
  leave_quota: number;
  is_active?: boolean;
  department?: Department | null;
  office_location?: OfficeLocation | null;
}

export interface Shift {
  id: string;
  name: string;
  start_time: string; // HH:mm:ss atau HH:mm
  end_time: string;
  late_tolerance_minutes: number;
  is_default: boolean;
}

export interface ShiftRule {
  id: string;
  shift_id: string;
  department_id?: string | null;
  section?: string | null;
  position?: string | null;
  updated_at?: string;
}

export interface BranchOperatingHour {
  id: string;
  office_location_id: string;
  day_of_week: number; // 0 = Senin ... 6 = Minggu
  is_closed: boolean;
  open_time: string | null; // HH:mm
  close_time: string | null; // HH:mm
}

export interface OfficeLocation {
  id: string;
  name: string;
  category: PlacementType;
  latitude: number;
  longitude: number;
  radius_meters: number;
  allow_outside: boolean;
  is_active: boolean;
}

export interface Attendance {
  id: string;
  employee_id: string;
  shift_id?: string | null;
  office_location_id?: string | null;
  attendance_date: string; // YYYY-MM-DD
  check_in_at?: string | null;
  check_out_at?: string | null;
  check_in_lat?: number | null;
  check_in_lon?: number | null;
  check_in_accuracy?: number | null;
  check_in_distance_m?: number | null;
  check_out_lat?: number | null;
  check_out_lon?: number | null;
  check_out_accuracy?: number | null;
  check_out_distance_m?: number | null;
  check_in_photo?: string | null;
  check_out_photo?: string | null;
  status: AttendanceStatus;
  check_in_geofence: GeofenceStatus;
  check_out_geofence?: GeofenceStatus | null;
  late_minutes: number;
  early_leave_minutes: number;
  is_mock_location: boolean;
  note?: string | null;
}

export interface LeaveRequest {
  id: string;
  employee_id: string;
  leave_type: LeaveType;
  start_date: string;
  end_date: string;
  half_day: boolean;
  total_days: number;
  reason: string;
  attachment_url?: string | null;
  status: RequestStatus;
  rejection_reason?: string | null;
  kabag_reviewed_at?: string | null;
  hrd_reviewed_at?: string | null;
  created_at: string;
}

export interface OvertimeRequest {
  id: string;
  employee_id: string;
  work_date: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  description: string;
  attachment_url?: string | null;
  status: RequestStatus;
  rejection_reason?: string | null;
  created_at: string;
}

export interface AttendanceCorrection {
  id: string;
  employee_id: string;
  attendance_id?: string | null;
  correction_type: 'check_in' | 'check_out';
  correction_date: string;
  corrected_time: string; // ISO
  reason: string;
  attachment_url?: string | null;
  status: RequestStatus;
  rejection_reason?: string | null;
  created_at: string;
}

export interface Holiday {
  id: string;
  holiday_date: string;
  name: string;
  is_active: boolean;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  target_role: Role | null;
  is_active: boolean;
  created_at: string;
}

export type RequestKind = 'leave' | 'overtime' | 'correction';

export interface RequestWithEmployee {
  kind: RequestKind;
  id: string;
  employee_id: string;
  employee_name: string;
  department_id?: string | null;
  label: string;
  detail: string;
  status: RequestStatus;
  created_at: string;
  rejection_reason?: string | null;
  raw: LeaveRequest | OvertimeRequest | AttendanceCorrection;
}

export interface ReviewPayload {
  kind: RequestKind;
  id: string;
  action: 'approve' | 'reject';
  reason?: string;
}
