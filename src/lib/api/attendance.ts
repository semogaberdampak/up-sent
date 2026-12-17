import type { Attendance, BranchOperatingHour, OfficeLocation, Profile, Shift } from '@/types';
import { supabase, isSupabaseEnabled, SUPABASE_BUCKET } from '@/lib/supabase';
import { loadDb, demoSubmitAttendance } from '@/lib/demoStore';
import { compressImage, fileToDataUrl } from '@/lib/image';
import type { GpsFix } from '@/lib/geolocation';
import { todayIso } from '@/lib/attendance';
import { ATTENDANCE_COLUMNS, PAGE_SIZE } from './shared';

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
  /** Jarak dari klien; hanya untuk tampilan. Server menghitung ulang jarak. */
  distance: number;
  office: OfficeLocation;
  shift: Shift;
  branchHoursToday?: BranchOperatingHour | null;
  photo?: File | null;
}

export async function submitAttendance(input: AttendanceInput): Promise<Attendance> {
  const { profile, mode, fix, office, shift, branchHoursToday, photo } = input;
  const date = todayIso();
  const photoUrl = photo ? await uploadProof(photo, `attendance/${profile.id}/${date}`) : null;

  if (isSupabaseEnabled && supabase) {
    // Waktu, jarak, geofence, dan status ditentukan server lewat RPC.
    const { data, error } =
      mode === 'check_in'
        ? await supabase.rpc('check_in', {
            p_lat: fix.latitude,
            p_lon: fix.longitude,
            p_accuracy: fix.accuracy,
            p_is_mock: fix.isMock,
            p_photo: photoUrl
          })
        : await supabase.rpc('check_out', {
            p_lat: fix.latitude,
            p_lon: fix.longitude,
            p_accuracy: fix.accuracy,
            p_photo: photoUrl
          });
    if (error) throw new Error(error.message);
    return data as Attendance;
  }

  // ---- mode demo: logika yang sama ada di demoStore ----
  return demoSubmitAttendance({
    profile,
    office,
    shift,
    branchHoursToday: branchHoursToday ?? null,
    fix,
    mode,
    photoUrl
  });
}

/** Riwayat presensi milik satu karyawan, berurutan terbaru dulu, dengan pagination. */
export async function fetchMyAttendances(
  employeeId: string,
  page = 0,
  pageSize = PAGE_SIZE
): Promise<Attendance[]> {
  const from = page * pageSize;
  const to = from + pageSize - 1;

  if (isSupabaseEnabled && supabase) {
    const { data, error } = await supabase
      .from('attendances')
      .select(ATTENDANCE_COLUMNS)
      .eq('employee_id', employeeId)
      .order('attendance_date', { ascending: false })
      .range(from, to);
    if (error) throw new Error(error.message);
    return (data as unknown as Attendance[]) ?? [];
  }

  const db = loadDb();
  return db.attendances
    .filter((a) => a.employee_id === employeeId)
    .sort((a, b) => b.attendance_date.localeCompare(a.attendance_date))
    .slice(from, from + pageSize);
}
