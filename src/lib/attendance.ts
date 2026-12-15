import type { AttendanceStatus, Shift } from '@/types';

function parseHHMM(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function toMinutes(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

/** Hitung menit terlambat berdasarkan jam masuk shift + toleransi. */
export function calcLateMinutes(now: Date, shift: Pick<Shift, 'start_time' | 'late_tolerance_minutes'>): number {
  const start = parseHHMM(shift.start_time);
  const late = toMinutes(now) - start - (shift.late_tolerance_minutes || 0);
  return Math.max(0, late);
}

/** Hitung menit pulang cepat berdasarkan jam pulang shift. */
export function calcEarlyLeaveMinutes(now: Date, shift: Pick<Shift, 'end_time'>): number {
  const end = parseHHMM(shift.end_time);
  return Math.max(0, end - toMinutes(now));
}

export function statusCheckIn(lateMinutes: number): AttendanceStatus {
  return lateMinutes > 0 ? 'terlambat' : 'hadir_tepat_waktu';
}

export function statusCheckOut(earlyMinutes: number, currentStatus: AttendanceStatus): AttendanceStatus {
  if (earlyMinutes > 0) return 'pulang_cepat';
  return currentStatus === 'terlambat' ? 'terlambat' : currentStatus;
}

export const STATUS_LABEL: Record<AttendanceStatus, string> = {
  hadir_tepat_waktu: 'Hadir Tepat Waktu',
  terlambat: 'Terlambat',
  pulang_cepat: 'Pulang Cepat',
  alpha: 'Alpha',
  dinas_luar: 'Dinas Luar'
};

export const STATUS_CLASS: Record<AttendanceStatus, string> = {
  hadir_tepat_waktu: 'bg-emerald-100 text-emerald-800',
  terlambat: 'bg-amber-100 text-amber-800',
  pulang_cepat: 'bg-orange-100 text-orange-800',
  alpha: 'bg-red-100 text-red-800',
  dinas_luar: 'bg-sky-100 text-sky-800'
};

export function formatTime(iso?: string | null): string {
  if (!iso) return '--:--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':');
}

export function formatDateId(isoDate?: string | null): string {
  if (!isoDate) return '-';
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function todayIso(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
