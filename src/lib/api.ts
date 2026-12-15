import type {
  Announcement,
  Attendance,
  AttendanceCorrection,
  BranchOperatingHour,
  GeofenceStatus,
  Holiday,
  LeaveRequest,
  LeaveType,
  OfficeLocation,
  OvertimeRequest,
  Profile,
  RequestKind,
  RequestStatus,
  RequestWithEmployee,
  ReviewPayload,
  Role,
  Shift
} from '@/types';
import { supabase, isSupabaseEnabled, SUPABASE_BUCKET } from '@/lib/supabase';
import { loadDb, saveDb, getDemoUserId, setDemoUserId, newId, type DemoDb } from '@/lib/demoStore';
import { compressImage, fileToDataUrl } from '@/lib/image';
import type { GpsFix } from '@/lib/geolocation';
import {
  calcEarlyLeaveMinutes,
  calcLateMinutes,
  statusCheckIn,
  statusCheckOut,
  todayIso
} from '@/lib/attendance';

export const DEMO_MODE = !isSupabaseEnabled;

/* ---------------- AUTH ---------------- */

function withDepartment(profile: Profile, db: DemoDb): Profile {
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

function pickOfficeForProfile(profile: Profile, offices: OfficeLocation[]): OfficeLocation | null {
  const active = offices.filter((o) => o.is_active);
  return (
    active.find((o) => o.id === profile.office_location_id) ??
    active.find((o) => o.category === (profile.placement_type ?? 'pusat')) ??
    active[0] ??
    null
  );
}

async function fetchProfileById(userId: string): Promise<Profile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('*, department:departments!profiles_department_id_fkey(*), office_location:office_locations!profiles_office_location_id_fkey(*)')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Profile | null) ?? null;
}

export async function fetchCurrentProfile(): Promise<Profile | null> {
  if (isSupabaseEnabled && supabase) {
    const { data } = await supabase.auth.getUser();
    if (!data.user) return null;
    return fetchProfileById(data.user.id);
  }
  const id = getDemoUserId();
  if (!id) return null;
  const db = loadDb();
  const p = db.profiles.find((x) => x.id === id);
  return p ? withDepartment(p, db) : null;
}

export async function signInDemo(profileId: string): Promise<Profile> {
  const db = loadDb();
  const p = db.profiles.find((x) => x.id === profileId);
  if (!p) throw new Error('Akun demo tidak ditemukan.');
  setDemoUserId(p.id);
  return withDepartment(p, db);
}

export async function signInWithEmail(email: string, password: string): Promise<Profile> {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
  const profile = await fetchProfileById(data.user.id);
  if (!profile) throw new Error('Profil belum dibuat. Hubungi HRD.');
  return profile;
}

export async function signOut(): Promise<void> {
  if (supabase) await supabase.auth.signOut();
  setDemoUserId(null);
}

export async function listDemoAccounts(): Promise<Profile[]> {
  const db = loadDb();
  return db.profiles.map((p) => withDepartment(p, db));
}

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
    const [officeRes, shiftRes, hoursRes, todayRes, annRes, holRes, attRes] = await Promise.all([
      supabase.from('office_locations').select('*').eq('is_active', true).order('created_at'),
      supabase.from('shifts').select('*').order('is_default', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('branch_operating_hours').select('*'),
      supabase.from('attendances').select('*').eq('employee_id', profile.id).eq('attendance_date', today).maybeSingle(),
      supabase
        .from('announcements')
        .select('*')
        .eq('is_active', true)
        .or(`target_role.is.null,target_role.eq.${profile.role}`)
        .order('created_at', { ascending: false })
        .limit(5),
      supabase.from('holidays').select('*').eq('is_active', true).order('holiday_date'),
      supabase
        .from('attendances')
        .select('*')
        .eq('employee_id', profile.id)
        .order('attendance_date', { ascending: false })
        .limit(60)
    ]);

    const firstError =
      officeRes.error || shiftRes.error || hoursRes.error || todayRes.error || annRes.error || holRes.error || attRes.error;
    if (firstError) throw new Error(firstError.message);

    const office = pickOfficeForProfile(profile, (officeRes.data as OfficeLocation[]) ?? []);
    const todayDow = (new Date().getDay() + 6) % 7; // 0 = Senin ... 6 = Minggu
    const branchHours =
      ((hoursRes.data as BranchOperatingHour[]) ?? []).find(
        (h) => h.office_location_id === office?.id && h.day_of_week === todayDow
      ) ?? null;

    return {
      office,
      shift: (shiftRes.data as Shift | null) ?? null,
      branchHoursToday: branchHours,
      todayAttendance: (todayRes.data as Attendance | null) ?? null,
      announcements: (annRes.data as Announcement[]) ?? [],
      holidays: (holRes.data as Holiday[]) ?? [],
      attendances: (attRes.data as Attendance[]) ?? []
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
    shift: db.shifts.find((s) => s.is_default) ?? db.shifts[0] ?? null,
    branchHoursToday: branchHours,
    todayAttendance: db.attendances.find((a) => a.employee_id === profile.id && a.attendance_date === today) ?? null,
    announcements: db.announcements
      .filter((a) => a.is_active && (!a.target_role || a.target_role === profile.role))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 5),
    holidays: db.holidays.filter((h) => h.is_active).sort((a, b) => a.holiday_date.localeCompare(b.holiday_date)),
    attendances: db.attendances
      .filter((a) => a.employee_id === profile.id)
      .sort((a, b) => b.attendance_date.localeCompare(a.attendance_date))
      .slice(0, 60)
  };
}

/* ---------------- UPLOAD BUKTI ---------------- */

export async function uploadProof(file: File, folder: string): Promise<string> {
  const compressed = await compressImage(file);
  if (!supabase) return fileToDataUrl(compressed);

  const ext = compressed.name.split('.').pop() || 'jpg';
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(SUPABASE_BUCKET).upload(path, compressed, {
    contentType: compressed.type,
    upsert: false
  });
  if (error) throw new Error(`Upload bukti gagal: ${error.message}`);
  const { data } = supabase.storage.from(SUPABASE_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/* ---------------- PRESENSI ---------------- */

export interface AttendanceInput {
  profile: Profile;
  mode: 'check_in' | 'check_out';
  fix: GpsFix;
  distance: number;
  office: OfficeLocation;
  shift: Shift;
  photo?: File | null;
}

export async function submitAttendance(input: AttendanceInput): Promise<Attendance> {
  const { profile, mode, fix, distance, office, shift } = input;
  const now = new Date();
  const date = todayIso(now);
  const geofence: GeofenceStatus = distance <= office.radius_meters ? 'dalam_radius' : 'luar_radius';

  if (geofence === 'luar_radius' && !office.allow_outside) {
    throw new Error('Anda berada di luar radius kantor. Presensi diblokir.');
  }

  const photoUrl = input.photo ? await uploadProof(input.photo, `attendance/${profile.id}/${date}`) : null;

  if (isSupabaseEnabled && supabase) {
    const existingRes = await supabase
      .from('attendances')
      .select('*')
      .eq('employee_id', profile.id)
      .eq('attendance_date', date)
      .maybeSingle();
    if (existingRes.error) throw new Error(existingRes.error.message);
    const existing = existingRes.data as Attendance | null;

    if (mode === 'check_in') {
      if (existing?.check_in_at) throw new Error('Anda sudah presensi masuk hari ini.');
      const lateMinutes = calcLateMinutes(now, shift);
      const status = geofence === 'luar_radius' ? 'dinas_luar' : statusCheckIn(lateMinutes);
      const payload = {
        employee_id: profile.id,
        shift_id: shift.id,
        office_location_id: office.id,
        attendance_date: date,
        check_in_at: now.toISOString(),
        check_in_lat: fix.latitude,
        check_in_lon: fix.longitude,
        check_in_accuracy: fix.accuracy,
        check_in_distance_m: distance,
        check_in_photo: photoUrl,
        status,
        check_in_geofence: geofence,
        late_minutes: status === 'dinas_luar' ? 0 : lateMinutes,
        is_mock_location: fix.isMock
      };
      const { data, error } = await supabase
        .from('attendances')
        .upsert(payload, { onConflict: 'employee_id,attendance_date' })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as Attendance;
    }

    if (!existing?.check_in_at) throw new Error('Belum ada presensi masuk hari ini.');
    if (existing.check_out_at) throw new Error('Anda sudah presensi pulang hari ini.');
    const earlyMinutes = calcEarlyLeaveMinutes(now, shift);
    const status =
      existing.status === 'dinas_luar' ? 'dinas_luar' : statusCheckOut(earlyMinutes, existing.status);
    const { data, error } = await supabase
      .from('attendances')
      .update({
        check_out_at: now.toISOString(),
        check_out_lat: fix.latitude,
        check_out_lon: fix.longitude,
        check_out_accuracy: fix.accuracy,
        check_out_distance_m: distance,
        check_out_photo: photoUrl,
        check_out_geofence: geofence,
        status,
        early_leave_minutes: status === 'dinas_luar' ? 0 : earlyMinutes
      })
      .eq('id', existing.id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as Attendance;
  }

  // ---- mode demo ----
  const db = loadDb();
  const idx = db.attendances.findIndex((a) => a.employee_id === profile.id && a.attendance_date === date);
  const existing = idx >= 0 ? db.attendances[idx] : null;

  if (mode === 'check_in') {
    if (existing?.check_in_at) throw new Error('Anda sudah presensi masuk hari ini.');
    const lateMinutes = calcLateMinutes(now, shift);
    const status = geofence === 'luar_radius' ? 'dinas_luar' : statusCheckIn(lateMinutes);
    const record: Attendance = {
      id: existing?.id ?? newId('att'),
      employee_id: profile.id,
      shift_id: shift.id,
      office_location_id: office.id,
      attendance_date: date,
      check_in_at: now.toISOString(),
      check_in_lat: fix.latitude,
      check_in_lon: fix.longitude,
      check_in_accuracy: fix.accuracy,
      check_in_distance_m: distance,
      check_in_photo: photoUrl,
      status,
      check_in_geofence: geofence,
      late_minutes: status === 'dinas_luar' ? 0 : lateMinutes,
      early_leave_minutes: 0,
      is_mock_location: fix.isMock
    };
    if (idx >= 0) db.attendances[idx] = { ...existing, ...record };
    else db.attendances.push(record);
    saveDb(db);
    return record;
  }

  if (!existing?.check_in_at) throw new Error('Belum ada presensi masuk hari ini.');
  if (existing.check_out_at) throw new Error('Anda sudah presensi pulang hari ini.');
  const earlyMinutes = calcEarlyLeaveMinutes(now, shift);
  const status =
    existing.status === 'dinas_luar' ? 'dinas_luar' : statusCheckOut(earlyMinutes, existing.status);
  const updated: Attendance = {
    ...existing,
    check_out_at: now.toISOString(),
    check_out_lat: fix.latitude,
    check_out_lon: fix.longitude,
    check_out_accuracy: fix.accuracy,
    check_out_distance_m: distance,
    check_out_photo: photoUrl,
    check_out_geofence: geofence,
    status,
    early_leave_minutes: status === 'dinas_luar' ? 0 : earlyMinutes
  };
  db.attendances[idx] = updated;
  saveDb(db);
  return updated;
}

/* ---------------- PENGAJUAN ---------------- */

export const LEAVE_LABELS: Record<LeaveType, string> = {
  cuti_tahunan: 'Cuti Tahunan',
  cuti_sakit: 'Cuti Sakit',
  cuti_melahirkan: 'Cuti Melahirkan',
  cuti_khusus: 'Cuti Khusus',
  izin_terlambat: 'Izin Terlambat',
  izin_pulang_awal: 'Izin Pulang Awal',
  izin_keperluan: 'Izin Keperluan Pribadi'
};

export function calcLeaveTotalDays(start: string, end: string, halfDay: boolean): number {
  const s = new Date(`${start}T00:00:00`).getTime();
  const e = new Date(`${end}T00:00:00`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 0;
  const days = Math.floor((e - s) / 86400000) + 1;
  if (halfDay && days === 1) return 0.5;
  return halfDay ? days - 0.5 : days;
}

export interface LeaveInput {
  employee_id: string;
  leave_type: LeaveType;
  start_date: string;
  end_date: string;
  half_day: boolean;
  reason: string;
  attachment?: File | null;
}

export async function createLeaveRequest(input: LeaveInput): Promise<void> {
  if (!input.reason.trim()) throw new Error('Alasan wajib diisi.');
  if (input.end_date < input.start_date) throw new Error('Tanggal selesai tidak boleh sebelum tanggal mulai.');
  const totalDays = calcLeaveTotalDays(input.start_date, input.end_date, input.half_day);
  if (totalDays <= 0) throw new Error('Rentang tanggal tidak valid.');
  if (input.leave_type === 'cuti_sakit' && !input.attachment) {
    throw new Error('Cuti sakit wajib melampirkan foto surat dokter.');
  }

  const attachmentUrl = input.attachment
    ? await uploadProof(input.attachment, `leave/${input.employee_id}`)
    : null;

  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from('leave_requests').insert({
      employee_id: input.employee_id,
      leave_type: input.leave_type,
      start_date: input.start_date,
      end_date: input.end_date,
      half_day: input.half_day,
      total_days: totalDays,
      reason: input.reason.trim(),
      attachment_url: attachmentUrl,
      status: 'pending_kabag'
    });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDb();
  const record: LeaveRequest = {
    id: newId('leave'),
    employee_id: input.employee_id,
    leave_type: input.leave_type,
    start_date: input.start_date,
    end_date: input.end_date,
    half_day: input.half_day,
    total_days: totalDays,
    reason: input.reason.trim(),
    attachment_url: attachmentUrl,
    status: 'pending_kabag',
    created_at: new Date().toISOString()
  };
  db.leaveRequests.push(record);
  saveDb(db);
}

export interface OvertimeInput {
  employee_id: string;
  work_date: string;
  start_time: string;
  end_time: string;
  description: string;
}

export function calcOvertimeMinutes(start: string, end: string): number {
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return 0;
  let diff = eh * 60 + em - (sh * 60 + sm);
  if (diff < 0) diff += 24 * 60;
  return diff;
}

export async function createOvertimeRequest(input: OvertimeInput): Promise<void> {
  if (!input.description.trim()) throw new Error('Keterangan pekerjaan wajib diisi.');
  const duration = calcOvertimeMinutes(input.start_time, input.end_time);
  if (duration <= 0) throw new Error('Jam selesai harus setelah jam mulai.');

  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from('overtime_requests').insert({
      employee_id: input.employee_id,
      work_date: input.work_date,
      start_time: input.start_time,
      end_time: input.end_time,
      duration_minutes: duration,
      description: input.description.trim(),
      status: 'pending_kabag'
    });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDb();
  const record: OvertimeRequest = {
    id: newId('ot'),
    employee_id: input.employee_id,
    work_date: input.work_date,
    start_time: input.start_time,
    end_time: input.end_time,
    duration_minutes: duration,
    description: input.description.trim(),
    status: 'pending_kabag',
    created_at: new Date().toISOString()
  };
  db.overtimeRequests.push(record);
  saveDb(db);
}

export interface CorrectionInput {
  employee_id: string;
  correction_type: 'check_in' | 'check_out';
  correction_date: string;
  corrected_time: string; // HH:mm
  reason: string;
  attachment?: File | null;
}

export async function createCorrectionRequest(input: CorrectionInput): Promise<void> {
  if (!input.reason.trim()) throw new Error('Alasan koreksi wajib diisi.');
  if (!input.correction_date || !input.corrected_time) throw new Error('Tanggal dan jam koreksi wajib diisi.');
  const correctedIso = new Date(`${input.correction_date}T${input.corrected_time}:00`).toISOString();
  const attachmentUrl = input.attachment
    ? await uploadProof(input.attachment, `corrections/${input.employee_id}`)
    : null;

  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from('attendance_corrections').insert({
      employee_id: input.employee_id,
      correction_type: input.correction_type,
      correction_date: input.correction_date,
      corrected_time: correctedIso,
      reason: input.reason.trim(),
      attachment_url: attachmentUrl,
      status: 'pending_kabag'
    });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDb();
  const record: AttendanceCorrection = {
    id: newId('corr'),
    employee_id: input.employee_id,
    attendance_id: db.attendances.find(
      (a) => a.employee_id === input.employee_id && a.attendance_date === input.correction_date
    )?.id ?? null,
    correction_type: input.correction_type,
    correction_date: input.correction_date,
    corrected_time: correctedIso,
    reason: input.reason.trim(),
    attachment_url: attachmentUrl,
    status: 'pending_kabag',
    created_at: new Date().toISOString()
  };
  db.corrections.push(record);
  saveDb(db);
}

/* ---------------- MAPPING PENGAJUAN ---------------- */

function formatRange(startDate: string, endDate: string): string {
  const fmt = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  return startDate === endDate ? fmt(startDate) : `${fmt(startDate)} - ${fmt(endDate)}`;
}

interface RequestEmployee {
  employee_name: string;
  department_id?: string | null;
}

function mapLeave(row: LeaveRequest, emp: RequestEmployee): RequestWithEmployee {
  return {
    kind: 'leave',
    id: row.id,
    employee_id: row.employee_id,
    employee_name: emp.employee_name,
    department_id: emp.department_id,
    label: LEAVE_LABELS[row.leave_type] ?? row.leave_type,
    detail:
      `${formatRange(row.start_date, row.end_date)}` +
      `${row.half_day ? ' (setengah hari)' : ''} • ${row.total_days} hari • ${row.reason}`,
    status: row.status,
    created_at: row.created_at,
    rejection_reason: row.rejection_reason,
    raw: row
  };
}

function mapOvertime(row: OvertimeRequest, emp: RequestEmployee): RequestWithEmployee {
  const hours = Math.floor(row.duration_minutes / 60);
  const mins = row.duration_minutes % 60;
  return {
    kind: 'overtime',
    id: row.id,
    employee_id: row.employee_id,
    employee_name: emp.employee_name,
    department_id: emp.department_id,
    label: 'Lembur',
    detail: `${formatRange(row.work_date, row.work_date)} • ${row.start_time.slice(0, 5)}-${row.end_time.slice(0, 5)} (${hours}j ${mins}m) • ${row.description}`,
    status: row.status,
    created_at: row.created_at,
    rejection_reason: row.rejection_reason,
    raw: row
  };
}

function mapCorrection(row: AttendanceCorrection, emp: RequestEmployee): RequestWithEmployee {
  const time = new Date(row.corrected_time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':');
  return {
    kind: 'correction',
    id: row.id,
    employee_id: row.employee_id,
    employee_name: emp.employee_name,
    department_id: emp.department_id,
    label: row.correction_type === 'check_in' ? 'Koreksi Masuk' : 'Koreksi Pulang',
    detail: `${formatRange(row.correction_date, row.correction_date)} • jam ${time} • ${row.reason}`,
    status: row.status,
    created_at: row.created_at,
    rejection_reason: row.rejection_reason,
    raw: row
  };
}

export async function fetchMyRequests(profile: Profile): Promise<RequestWithEmployee[]> {
  const emp: RequestEmployee = {
    employee_name: profile.full_name,
    department_id: profile.department_id ?? null
  };

  if (isSupabaseEnabled && supabase) {
    const [leaveRes, otRes, corrRes] = await Promise.all([
      supabase.from('leave_requests').select('*').eq('employee_id', profile.id).order('created_at', { ascending: false }),
      supabase.from('overtime_requests').select('*').eq('employee_id', profile.id).order('created_at', { ascending: false }),
      supabase.from('attendance_corrections').select('*').eq('employee_id', profile.id).order('created_at', { ascending: false })
    ]);
    const err = leaveRes.error || otRes.error || corrRes.error;
    if (err) throw new Error(err.message);
    return [
      ...((leaveRes.data as LeaveRequest[]) ?? []).map((r) => mapLeave(r, emp)),
      ...((otRes.data as OvertimeRequest[]) ?? []).map((r) => mapOvertime(r, emp)),
      ...((corrRes.data as AttendanceCorrection[]) ?? []).map((r) => mapCorrection(r, emp))
    ].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  const db = loadDb();
  return [
    ...db.leaveRequests.filter((r) => r.employee_id === profile.id).map((r) => mapLeave(r, emp)),
    ...db.overtimeRequests.filter((r) => r.employee_id === profile.id).map((r) => mapOvertime(r, emp)),
    ...db.corrections.filter((r) => r.employee_id === profile.id).map((r) => mapCorrection(r, emp))
  ].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/* ---------------- APPROVAL ---------------- */

export async function getKabagDepartmentId(profile: Profile): Promise<string | null> {
  if (isSupabaseEnabled && supabase) {
    const { data } = await supabase.from('departments').select('id').eq('kabag_id', profile.id).maybeSingle();
    return (data?.id as string | undefined) ?? profile.department_id ?? null;
  }
  const db = loadDb();
  const dept = db.departments.find((d) => d.kabag_id === profile.id);
  return dept?.id ?? profile.department_id ?? null;
}

export async function fetchApprovalRequests(profile: Profile): Promise<RequestWithEmployee[]> {
  if (profile.role === 'employee') return [];

  if (isSupabaseEnabled && supabase) {
    const statuses: RequestStatus[] =
      profile.role === 'hrd' ? ['pending_kabag', 'pending_hrd'] : ['pending_kabag'];
    const selects = '*, employee:profiles!employee_id(full_name, department_id)';
    const [leaveRes, otRes, corrRes] = await Promise.all([
      supabase.from('leave_requests').select(selects).in('status', statuses).order('created_at', { ascending: true }),
      supabase.from('overtime_requests').select(selects).in('status', statuses).order('created_at', { ascending: true }),
      supabase.from('attendance_corrections').select(selects).in('status', statuses).order('created_at', { ascending: true })
    ]);
    const err = leaveRes.error || otRes.error || corrRes.error;
    if (err) throw new Error(err.message);

    const deptId = profile.role === 'kabag' ? await getKabagDepartmentId(profile) : null;

    const pickEmp = (row: { employee?: { full_name?: string; department_id?: string | null } | null }): RequestEmployee => ({
      employee_name: row.employee?.full_name ?? 'Karyawan',
      department_id: row.employee?.department_id ?? null
    });

    let all: RequestWithEmployee[] = [
      ...((leaveRes.data as (LeaveRequest & { employee?: { full_name?: string; department_id?: string | null } | null })[]) ?? []).map((r) => mapLeave(r, pickEmp(r))),
      ...((otRes.data as (OvertimeRequest & { employee?: { full_name?: string; department_id?: string | null } | null })[]) ?? []).map((r) => mapOvertime(r, pickEmp(r))),
      ...((corrRes.data as (AttendanceCorrection & { employee?: { full_name?: string; department_id?: string | null } | null })[]) ?? []).map((r) => mapCorrection(r, pickEmp(r)))
    ];

    if (profile.role === 'kabag') {
      all = all.filter((r) => r.department_id === deptId);
    }
    return all.sort((a, b) => a.created_at.localeCompare(b.created_at));
  }

  const db = loadDb();
  const deptId = profile.role === 'kabag' ? await getKabagDepartmentId(profile) : null;
  const empOf = (employeeId: string): RequestEmployee => {
    const p = db.profiles.find((x) => x.id === employeeId);
    return { employee_name: p?.full_name ?? 'Karyawan', department_id: p?.department_id ?? null };
  };

  const statuses: RequestStatus[] = profile.role === 'hrd' ? ['pending_kabag', 'pending_hrd'] : ['pending_kabag'];
  const all: RequestWithEmployee[] = [
    ...db.leaveRequests.filter((r) => statuses.includes(r.status)).map((r) => mapLeave(r, empOf(r.employee_id))),
    ...db.overtimeRequests.filter((r) => statuses.includes(r.status)).map((r) => mapOvertime(r, empOf(r.employee_id))),
    ...db.corrections.filter((r) => statuses.includes(r.status)).map((r) => mapCorrection(r, empOf(r.employee_id)))
  ];

  return all
    .filter((r) => profile.role === 'hrd' || r.department_id === deptId)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

function tableForKind(kind: RequestKind): string {
  if (kind === 'leave') return 'leave_requests';
  if (kind === 'overtime') return 'overtime_requests';
  return 'attendance_corrections';
}

export async function reviewRequest(payload: ReviewPayload, reviewer: Profile): Promise<void> {
  if (reviewer.role === 'employee') throw new Error('Anda tidak berwenang menyetujui pengajuan.');
  if (payload.action === 'reject' && !payload.reason?.trim()) {
    throw new Error('Alasan penolakan wajib diisi.');
  }

  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.rpc('review_request', {
      p_table: tableForKind(payload.kind),
      p_id: payload.id,
      p_action: payload.action,
      p_reason: payload.reason?.trim() ?? null
    });
    if (error) throw new Error(error.message);
    return;
  }

  // ---- mode demo ----
  const db = loadDb();
  const nextStatus: RequestStatus =
    payload.action === 'reject' ? 'rejected' : reviewer.role === 'kabag' ? 'pending_hrd' : 'approved';
  const now = new Date().toISOString();

  const applyReview = <T extends { status: RequestStatus; rejection_reason?: string | null }>(row: T): void => {
    row.status = nextStatus;
    if (payload.action === 'reject') row.rejection_reason = payload.reason?.trim() ?? null;
  };

  if (payload.kind === 'leave') {
    const row = db.leaveRequests.find((r) => r.id === payload.id);
    if (!row) throw new Error('Pengajuan cuti tidak ditemukan.');
    const wasApproved = row.status === 'approved';
    applyReview(row);
    if (nextStatus === 'approved' && !wasApproved && row.leave_type === 'cuti_tahunan') {
      const p = db.profiles.find((x) => x.id === row.employee_id);
      if (p) p.leave_quota = Math.max(0, p.leave_quota - row.total_days);
    }
  } else if (payload.kind === 'overtime') {
    const row = db.overtimeRequests.find((r) => r.id === payload.id);
    if (!row) throw new Error('Pengajuan lembur tidak ditemukan.');
    applyReview(row);
  } else {
    const row = db.corrections.find((r) => r.id === payload.id);
    if (!row) throw new Error('Pengajuan koreksi tidak ditemukan.');
    const wasApproved = row.status === 'approved';
    applyReview(row);
    if (nextStatus === 'approved' && !wasApproved) {
      let att = db.attendances.find(
        (a) => a.employee_id === row.employee_id && a.attendance_date === row.correction_date
      );
      if (!att) {
        att = {
          id: newId('att'),
          employee_id: row.employee_id,
          attendance_date: row.correction_date,
          status: 'hadir_tepat_waktu',
          check_in_geofence: 'dalam_radius',
          late_minutes: 0,
          early_leave_minutes: 0,
          is_mock_location: false
        };
        db.attendances.push(att);
      }
      if (row.correction_type === 'check_in') att.check_in_at = row.corrected_time;
      else att.check_out_at = row.corrected_time;
      row.attendance_id = att.id;
    }
  }
  saveDb(db);
}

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

export async function fetchRecap(month: string, departmentId?: string): Promise<RecapRow[]> {
  const { start, end } = monthRange(month);

  if (isSupabaseEnabled && supabase) {
    const [attRes, profRes] = await Promise.all([
      supabase
        .from('attendances')
        .select('*')
        .gte('attendance_date', start)
        .lte('attendance_date', end)
        .order('attendance_date', { ascending: false }),
      supabase.from('profiles').select('*, department:departments!profiles_department_id_fkey(name)')
    ]);
    const err = attRes.error || profRes.error;
    if (err) throw new Error(err.message);
    const profiles = (profRes.data as (Profile & { department?: { name?: string } | null })[]) ?? [];
    const pmap = new Map(profiles.map((p) => [p.id, p]));
    return ((attRes.data as Attendance[]) ?? [])
      .map((a) => {
        const p = pmap.get(a.employee_id);
        return {
          id: a.id,
          employee_name: p?.full_name ?? 'Karyawan',
          department_name: p?.department?.name ?? '-',
          department_id: p?.department_id ?? null,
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
      })
      .filter((r) => !departmentId || r.department_id === departmentId)
      .map(({ department_id: _d, ...rest }) => rest);
  }

  const db = loadDb();
  return db.attendances
    .filter((a) => a.attendance_date >= start && a.attendance_date <= end)
    .map((a) => {
      const p = db.profiles.find((x) => x.id === a.employee_id);
      return {
        id: a.id,
        employee_name: p?.full_name ?? 'Karyawan',
        department_name: deptName(db, p?.department_id),
        department_id: p?.department_id ?? null,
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
    })
    .filter((r) => !departmentId || r.department_id === departmentId)
    .sort((a, b) => b.attendance_date.localeCompare(a.attendance_date))
    .map(({ department_id: _d, ...rest }) => rest);
}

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
      .select('id, full_name, department_id, position, role, is_active, department:departments!profiles_department_id_fkey(name)')
      .eq('is_active', true)
      .order('full_name');
    if (deptId) profQuery = profQuery.eq('department_id', deptId);
    const [profRes, attRes] = await Promise.all([
      profQuery,
      supabase.from('attendances').select('*').eq('attendance_date', today)
    ]);
    const err = profRes.error || attRes.error;
    if (err) throw new Error(err.message);

    const profs = (profRes.data as unknown as (Profile & { department?: { name?: string } | null })[]) ?? [];
    const atts = (attRes.data as Attendance[]) ?? [];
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

/* ---------------- MASTER DATA HRD ---------------- */

export async function listEmployees(): Promise<Profile[]> {
  if (isSupabaseEnabled && supabase) {
    const { data, error } = await supabase
      .from('profiles')
      .select('*, department:departments!profiles_department_id_fkey(*), office_location:office_locations!profiles_office_location_id_fkey(*)')
      .order('full_name');
    if (error) throw new Error(error.message);
    return (data as Profile[]) ?? [];
  }
  const db = loadDb();
  return db.profiles.map((p) => withDepartment(p, db)).sort((a, b) => a.full_name.localeCompare(b.full_name));
}

export interface EmployeeUpdate {
  role: Role;
  department_id: string | null;
  placement_type: 'pusat' | 'cabang';
  office_location_id: string | null;
  position: string;
  leave_quota: number;
  is_active: boolean;
}

export interface EmployeeCreate extends EmployeeUpdate {
  full_name: string;
  email: string;
  password?: string;
}

function validateEmployeePlacement(input: EmployeeUpdate): void {
  if (!(input.leave_quota >= 0)) throw new Error('Kuota cuti tidak boleh negatif.');
  if (input.placement_type === 'cabang' && !input.office_location_id) {
    throw new Error('Pilih cabang untuk karyawan dengan penempatan Cabang.');
  }
}

export async function updateEmployee(id: string, input: EmployeeUpdate): Promise<void> {
  validateEmployeePlacement(input);
  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from('profiles').update(input).eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const db = loadDb();
  const row = db.profiles.find((p) => p.id === id);
  if (!row) throw new Error('Karyawan tidak ditemukan.');
  Object.assign(row, input);
  saveDb(db);
}

export async function createEmployee(input: EmployeeCreate): Promise<void> {
  const full_name = input.full_name.trim();
  const email = input.email.trim().toLowerCase();
  if (!full_name) throw new Error('Nama karyawan wajib diisi.');
  if (!email) throw new Error('Email wajib diisi.');
  validateEmployeePlacement(input);

  if (isSupabaseEnabled && supabase) {
    if (!input.password || input.password.length < 6) {
      throw new Error('Password minimal 6 karakter.');
    }
    const { data, error } = await supabase.functions.invoke('create-employee', {
      body: {
        full_name,
        email,
        password: input.password,
        role: input.role,
        department_id: input.department_id,
        placement_type: input.placement_type,
        office_location_id: input.office_location_id,
        position: input.position.trim(),
        leave_quota: input.leave_quota,
        is_active: input.is_active
      }
    });
    if (error) {
      let detail = '';
      const context = (error as { context?: Response }).context;
      if (context && typeof context.clone === 'function') {
        try {
          const text = await context.clone().text();
          try {
            const parsed = JSON.parse(text) as { error?: string; message?: string };
            detail = parsed.error || parsed.message || text;
          } catch {
            detail = text;
          }
        } catch {
          // abaikan, pakai pesan bawaan
        }
      }
      if (!detail && /failed to send|fetch/i.test(error.message ?? '')) {
        detail = 'Tidak dapat menghubungi server. Periksa koneksi internet.';
      }
      throw new Error(detail || error.message || 'Gagal menambah karyawan.');
    }
    const result = data as { error?: string } | null;
    if (result?.error) throw new Error(result.error);
    return;
  }

  const db = loadDb();
  if (db.profiles.some((p) => (p.email ?? '').toLowerCase() === email)) {
    throw new Error('Email sudah dipakai karyawan lain.');
  }
  db.profiles.push({
    id: newId('user'),
    full_name,
    email,
    role: input.role,
    department_id: input.department_id,
    placement_type: input.placement_type,
    office_location_id: input.office_location_id,
    position: input.position.trim(),
    leave_quota: input.leave_quota,
    is_active: input.is_active
  });
  saveDb(db);
}

export async function listDepartments(): Promise<{ id: string; name: string }[]> {
  if (isSupabaseEnabled && supabase) {
    const { data, error } = await supabase.from('departments').select('id, name').order('name');
    if (error) throw new Error(error.message);
    return (data as { id: string; name: string }[]) ?? [];
  }
  return loadDb().departments.map((d) => ({ id: d.id, name: d.name }));
}

export async function listOfficeLocations(): Promise<OfficeLocation[]> {
  if (isSupabaseEnabled && supabase) {
    const { data, error } = await supabase.from('office_locations').select('*').order('created_at');
    if (error) throw new Error(error.message);
    return (data as OfficeLocation[]) ?? [];
  }
  return loadDb().officeLocations;
}

export type OfficeInput = Omit<OfficeLocation, 'id'> & { id?: string };

export async function saveOfficeLocation(input: OfficeInput): Promise<void> {
  if (isSupabaseEnabled && supabase) {
    const { error } = input.id
      ? await supabase.from('office_locations').update(input).eq('id', input.id)
      : await supabase.from('office_locations').insert(input);
    if (error) throw new Error(error.message);
    return;
  }
  const db = loadDb();
  if (input.id) {
    const idx = db.officeLocations.findIndex((o) => o.id === input.id);
    if (idx >= 0) db.officeLocations[idx] = { ...input, id: input.id };
  } else {
    db.officeLocations.push({ ...input, id: newId('office') });
  }
  saveDb(db);
}

export async function deleteOfficeLocation(id: string): Promise<void> {
  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from('office_locations').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const db = loadDb();
  db.officeLocations = db.officeLocations.filter((o) => o.id !== id);
  const mainPusat = db.officeLocations.find((o) => o.category === 'pusat' && o.is_active) ?? null;
  db.profiles = db.profiles.map((p) =>
    p.office_location_id === id
      ? { ...p, placement_type: 'pusat', office_location_id: mainPusat?.id ?? null }
      : p
  );
  saveDb(db);
}

export async function listAllAnnouncements(): Promise<Announcement[]> {
  if (isSupabaseEnabled && supabase) {
    const { data, error } = await supabase.from('announcements').select('*').order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as Announcement[]) ?? [];
  }
  return [...loadDb().announcements].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export interface AnnouncementInput {
  title: string;
  content: string;
  target_role: Profile['role'] | null;
}

export async function createAnnouncement(input: AnnouncementInput, profile: Profile): Promise<void> {
  if (!input.title.trim() || !input.content.trim()) throw new Error('Judul dan isi pengumuman wajib diisi.');
  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from('announcements').insert({
      title: input.title.trim(),
      content: input.content.trim(),
      target_role: input.target_role,
      is_active: true,
      created_by: profile.id
    });
    if (error) throw new Error(error.message);
    return;
  }
  const db = loadDb();
  db.announcements.push({
    id: newId('ann'),
    title: input.title.trim(),
    content: input.content.trim(),
    target_role: input.target_role,
    is_active: true,
    created_at: new Date().toISOString()
  });
  saveDb(db);
}

export async function setAnnouncementActive(id: string, active: boolean): Promise<void> {
  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from('announcements').update({ is_active: active }).eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const db = loadDb();
  const row = db.announcements.find((a) => a.id === id);
  if (row) row.is_active = active;
  saveDb(db);
}

export async function addHoliday(date: string, name: string): Promise<void> {
  if (!date || !name.trim()) throw new Error('Tanggal dan nama hari libur wajib diisi.');
  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from('holidays').insert({ holiday_date: date, name: name.trim(), is_active: true });
    if (error) throw new Error(error.message);
    return;
  }
  const db = loadDb();
  if (db.holidays.some((h) => h.holiday_date === date)) throw new Error('Tanggal libur sudah ada.');
  db.holidays.push({ id: newId('hol'), holiday_date: date, name: name.trim(), is_active: true });
  saveDb(db);
}

export async function deleteHoliday(id: string): Promise<void> {
  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from('holidays').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const db = loadDb();
  db.holidays = db.holidays.filter((h) => h.id !== id);
  saveDb(db);
}

export async function listHolidays(): Promise<Holiday[]> {
  if (isSupabaseEnabled && supabase) {
    const { data, error } = await supabase.from('holidays').select('*').order('holiday_date');
    if (error) throw new Error(error.message);
    return (data as Holiday[]) ?? [];
  }
  return [...loadDb().holidays].sort((a, b) => a.holiday_date.localeCompare(b.holiday_date));
}

export async function listShifts(): Promise<Shift[]> {
  if (isSupabaseEnabled && supabase) {
    const { data, error } = await supabase.from('shifts').select('*').order('name');
    if (error) throw new Error(error.message);
    return (data as Shift[]) ?? [];
  }
  return loadDb().shifts;
}

export async function listBranchOperatingHours(): Promise<BranchOperatingHour[]> {
  if (isSupabaseEnabled && supabase) {
    const { data, error } = await supabase
      .from('branch_operating_hours')
      .select('*')
      .order('office_location_id')
      .order('day_of_week');
    if (error) throw new Error(error.message);
    return (data as BranchOperatingHour[]) ?? [];
  }
  return loadDb().branchOperatingHours;
}

export type BranchHourInput = Omit<BranchOperatingHour, 'id' | 'office_location_id'>;

export async function saveBranchOperatingHours(
  officeLocationId: string,
  rows: BranchHourInput[]
): Promise<void> {
  if (rows.length !== 7) throw new Error('Jam operasional harus berisi 7 hari.');
  for (const row of rows) {
    if (row.day_of_week < 0 || row.day_of_week > 6) throw new Error('Hari tidak valid.');
    if (!row.is_closed) {
      if (!row.open_time || !row.close_time) throw new Error('Jam buka dan jam tutup wajib diisi.');
      if (row.open_time === row.close_time) throw new Error('Jam buka dan jam tutup tidak boleh sama.');
    }
  }

  if (isSupabaseEnabled && supabase) {
    const payload = rows.map((row) => ({
      office_location_id: officeLocationId,
      day_of_week: row.day_of_week,
      is_closed: row.is_closed,
      open_time: row.is_closed ? null : row.open_time,
      close_time: row.is_closed ? null : row.close_time
    }));
    const { error } = await supabase
      .from('branch_operating_hours')
      .upsert(payload, { onConflict: 'office_location_id,day_of_week' });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDb();
  db.branchOperatingHours = db.branchOperatingHours.filter((h) => h.office_location_id !== officeLocationId);
  rows.forEach((row) => {
    db.branchOperatingHours.push({
      ...row,
      open_time: row.is_closed ? null : row.open_time,
      close_time: row.is_closed ? null : row.close_time,
      id: newId('hours'),
      office_location_id: officeLocationId
    });
  });
  saveDb(db);
}

export async function saveShift(input: Omit<Shift, 'id'> & { id?: string }): Promise<void> {
  if (!input.name.trim()) throw new Error('Nama shift wajib diisi.');
  if (isSupabaseEnabled && supabase) {
    const { error } = input.id
      ? await supabase.from('shifts').update(input).eq('id', input.id)
      : await supabase.from('shifts').insert(input);
    if (error) throw new Error(error.message);
    return;
  }
  const db = loadDb();
  if (input.id) {
    const idx = db.shifts.findIndex((s) => s.id === input.id);
    if (idx >= 0) db.shifts[idx] = { ...input, id: input.id };
  } else {
    db.shifts.push({ ...input, id: newId('shift') });
  }
  saveDb(db);
}
