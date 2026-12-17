import type {
  AttendanceCorrection,
  LeaveRequest,
  OvertimeRequest,
  Profile,
  RequestKind,
  RequestStatus,
  RequestWithEmployee,
  ReviewPayload
} from '@/types';
import { supabase, isSupabaseEnabled } from '@/lib/supabase';
import { loadDb, newId, saveDb } from '@/lib/demoStore';
import {
  CORRECTION_COLUMNS,
  LEAVE_COLUMNS,
  OVERTIME_COLUMNS
} from './shared';
import { mapCorrection, mapLeave, mapOvertime, type RequestEmployee } from './requests';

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

const EMPLOYEE_EMBED = 'employee:profiles!employee_id(full_name, department_id)';

type RequestRow = {
  employee?: { full_name?: string; department_id?: string | null } | null;
};

export async function fetchApprovalRequests(profile: Profile): Promise<RequestWithEmployee[]> {
  if (profile.role === 'employee') return [];

  if (isSupabaseEnabled && supabase) {
    const statuses: RequestStatus[] =
      profile.role === 'hrd' ? ['pending_kabag', 'pending_hrd'] : ['pending_kabag'];
    const [leaveRes, otRes, corrRes] = await Promise.all([
      supabase
        .from('leave_requests')
        .select(`${LEAVE_COLUMNS}, ${EMPLOYEE_EMBED}`)
        .in('status', statuses)
        .order('created_at', { ascending: true }),
      supabase
        .from('overtime_requests')
        .select(`${OVERTIME_COLUMNS}, ${EMPLOYEE_EMBED}`)
        .in('status', statuses)
        .order('created_at', { ascending: true }),
      supabase
        .from('attendance_corrections')
        .select(`${CORRECTION_COLUMNS}, ${EMPLOYEE_EMBED}`)
        .in('status', statuses)
        .order('created_at', { ascending: true })
    ]);
    const err = leaveRes.error || otRes.error || corrRes.error;
    if (err) throw new Error(err.message);

    const deptId = profile.role === 'kabag' ? await getKabagDepartmentId(profile) : null;

    const pickEmp = (row: RequestRow): RequestEmployee => ({
      employee_name: row.employee?.full_name ?? 'Karyawan',
      department_id: row.employee?.department_id ?? null
    });

    let all: RequestWithEmployee[] = [
      ...((leaveRes.data as (LeaveRequest & RequestRow)[]) ?? []).map((r) => mapLeave(r, pickEmp(r))),
      ...((otRes.data as (OvertimeRequest & RequestRow)[]) ?? []).map((r) => mapOvertime(r, pickEmp(r))),
      ...((corrRes.data as (AttendanceCorrection & RequestRow)[]) ?? []).map((r) =>
        mapCorrection(r, pickEmp(r))
      )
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

  const statuses: RequestStatus[] =
    profile.role === 'hrd' ? ['pending_kabag', 'pending_hrd'] : ['pending_kabag'];
  const all: RequestWithEmployee[] = [
    ...db.leaveRequests.filter((r) => statuses.includes(r.status)).map((r) => mapLeave(r, empOf(r.employee_id))),
    ...db.overtimeRequests
      .filter((r) => statuses.includes(r.status))
      .map((r) => mapOvertime(r, empOf(r.employee_id))),
    ...db.corrections
      .filter((r) => statuses.includes(r.status))
      .map((r) => mapCorrection(r, empOf(r.employee_id)))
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
