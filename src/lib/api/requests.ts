import type {
  AttendanceCorrection,
  LeaveRequest,
  LeaveType,
  OvertimeRequest,
  Profile,
  RequestWithEmployee
} from '@/types';
import { supabase, isSupabaseEnabled } from '@/lib/supabase';
import { loadDb, newId, saveDb } from '@/lib/demoStore';
import { uploadProof } from './attendance';
import { CORRECTION_COLUMNS, LEAVE_COLUMNS, OVERTIME_COLUMNS } from './shared';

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
    attendance_id:
      db.attendances.find(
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
  const fmt = (d: string) =>
    new Date(`${d}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  return startDate === endDate ? fmt(startDate) : `${fmt(startDate)} - ${fmt(endDate)}`;
}

export interface RequestEmployee {
  employee_name: string;
  department_id?: string | null;
}

export function mapLeave(row: LeaveRequest, emp: RequestEmployee): RequestWithEmployee {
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

export function mapOvertime(row: OvertimeRequest, emp: RequestEmployee): RequestWithEmployee {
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

export function mapCorrection(row: AttendanceCorrection, emp: RequestEmployee): RequestWithEmployee {
  const time = new Date(row.corrected_time)
    .toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
    .replace('.', ':');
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
      supabase
        .from('leave_requests')
        .select(LEAVE_COLUMNS)
        .eq('employee_id', profile.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('overtime_requests')
        .select(OVERTIME_COLUMNS)
        .eq('employee_id', profile.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('attendance_corrections')
        .select(CORRECTION_COLUMNS)
        .eq('employee_id', profile.id)
        .order('created_at', { ascending: false })
    ]);
    const err = leaveRes.error || otRes.error || corrRes.error;
    if (err) throw new Error(err.message);
    return [
      ...((leaveRes.data as unknown as LeaveRequest[]) ?? []).map((r) => mapLeave(r, emp)),
      ...((otRes.data as unknown as OvertimeRequest[]) ?? []).map((r) => mapOvertime(r, emp)),
      ...((corrRes.data as unknown as AttendanceCorrection[]) ?? []).map((r) => mapCorrection(r, emp))
    ].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  const db = loadDb();
  return [
    ...db.leaveRequests.filter((r) => r.employee_id === profile.id).map((r) => mapLeave(r, emp)),
    ...db.overtimeRequests.filter((r) => r.employee_id === profile.id).map((r) => mapOvertime(r, emp)),
    ...db.corrections.filter((r) => r.employee_id === profile.id).map((r) => mapCorrection(r, emp))
  ].sort((a, b) => b.created_at.localeCompare(a.created_at));
}
