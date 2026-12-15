import type {
  Announcement,
  Attendance,
  AttendanceCorrection,
  BranchOperatingHour,
  Department,
  Holiday,
  LeaveRequest,
  OfficeLocation,
  OvertimeRequest,
  Profile,
  Shift
} from '@/types';
import { todayIso } from '@/lib/attendance';

export interface DemoDb {
  departments: Department[];
  profiles: Profile[];
  shifts: Shift[];
  officeLocations: OfficeLocation[];
  branchOperatingHours: BranchOperatingHour[];
  attendances: Attendance[];
  leaveRequests: LeaveRequest[];
  overtimeRequests: OvertimeRequest[];
  corrections: AttendanceCorrection[];
  holidays: Holiday[];
  announcements: Announcement[];
}

const DB_KEY = 'presensi-demo-db-v1';
const USER_KEY = 'presensi-demo-user-v1';

export function newId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

function isoAt(date: Date, hour: number, minute: number): string {
  const d = new Date(date);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function seedDb(): DemoDb {
  const now = new Date();
  const today = todayIso(now);

  const deptUmum: Department = { id: 'dept-umum', name: 'Umum', code: 'UMUM', kabag_id: 'user-kabag' };
  const deptKeu: Department = { id: 'dept-keuangan', name: 'Keuangan', code: 'KEU', kabag_id: null };
  const deptOps: Department = { id: 'dept-operasional', name: 'Operasional', code: 'OPS', kabag_id: null };

  const profiles: Profile[] = [
    {
      id: 'user-karyawan',
      full_name: 'Budi Santoso',
      email: 'budi@demo.local',
      role: 'employee',
      department_id: deptUmum.id,
      placement_type: 'pusat',
      office_location_id: 'office-pusat',
      position: 'Staf Administrasi',
      phone: '0812-0000-0001',
      leave_quota: 12,
      is_active: true
    },
    {
      id: 'user-kabag',
      full_name: 'Siti Aminah',
      email: 'siti@demo.local',
      role: 'kabag',
      department_id: deptUmum.id,
      placement_type: 'pusat',
      office_location_id: 'office-pusat',
      position: 'Kepala Bagian Umum',
      phone: '0812-0000-0002',
      leave_quota: 12,
      is_active: true
    },
    {
      id: 'user-hrd',
      full_name: 'Andi Wijaya',
      email: 'andi@demo.local',
      role: 'hrd',
      department_id: deptUmum.id,
      placement_type: 'pusat',
      office_location_id: 'office-pusat',
      position: 'HRD Manager',
      phone: '0812-0000-0003',
      leave_quota: 12,
      is_active: true
    },
    {
      id: 'user-karyawan-2',
      full_name: 'Rina Lestari',
      email: 'rina@demo.local',
      role: 'employee',
      department_id: deptKeu.id,
      placement_type: 'cabang',
      office_location_id: 'office-cabang-bandung',
      position: 'Staf Keuangan',
      phone: '0812-0000-0004',
      leave_quota: 12,
      is_active: true
    }
  ];

  const shifts: Shift[] = [
    { id: 'shift-reguler', name: 'Shift Reguler', start_time: '08:00:00', end_time: '17:00:00', late_tolerance_minutes: 15, is_default: true }
  ];

  const officeLocations: OfficeLocation[] = [
    {
      id: 'office-pusat',
      name: 'Kantor Pusat',
      category: 'pusat',
      latitude: -6.2,
      longitude: 106.816666,
      radius_meters: 150,
      allow_outside: false,
      is_active: true
    },
    {
      id: 'office-cabang-bandung',
      name: 'Cabang Bandung',
      category: 'cabang',
      latitude: -6.917464,
      longitude: 107.619123,
      radius_meters: 150,
      allow_outside: false,
      is_active: true
    },
    {
      id: 'office-cabang-surabaya',
      name: 'Cabang Surabaya',
      category: 'cabang',
      latitude: -7.257472,
      longitude: 112.75209,
      radius_meters: 150,
      allow_outside: false,
      is_active: true
    }
  ];

  const branchOperatingHours: BranchOperatingHour[] = [
    // Cabang Bandung: Senin-Jumat 08:00-17:00, Sabtu 08:00-13:00, Minggu libur
    ...[0, 1, 2, 3, 4].map((d): BranchOperatingHour => ({
      id: `hours-bandung-${d}`,
      office_location_id: 'office-cabang-bandung',
      day_of_week: d,
      is_closed: false,
      open_time: '08:00',
      close_time: '17:00'
    })),
    { id: 'hours-bandung-5', office_location_id: 'office-cabang-bandung', day_of_week: 5, is_closed: false, open_time: '08:00', close_time: '13:00' },
    { id: 'hours-bandung-6', office_location_id: 'office-cabang-bandung', day_of_week: 6, is_closed: true, open_time: null, close_time: null },
    // Cabang Surabaya: Senin-Sabtu 09:00-18:00, Minggu libur
    ...[0, 1, 2, 3, 4, 5].map((d): BranchOperatingHour => ({
      id: `hours-surabaya-${d}`,
      office_location_id: 'office-cabang-surabaya',
      day_of_week: d,
      is_closed: false,
      open_time: '09:00',
      close_time: '18:00'
    })),
    { id: 'hours-surabaya-6', office_location_id: 'office-cabang-surabaya', day_of_week: 6, is_closed: true, open_time: null, close_time: null },
    // Kantor Pusat: Senin-Jumat 08:00-17:00, Sabtu-Minggu libur
    ...[0, 1, 2, 3, 4].map((d): BranchOperatingHour => ({
      id: `hours-pusat-${d}`,
      office_location_id: 'office-pusat',
      day_of_week: d,
      is_closed: false,
      open_time: '08:00',
      close_time: '17:00'
    })),
    { id: 'hours-pusat-5', office_location_id: 'office-pusat', day_of_week: 5, is_closed: true, open_time: null, close_time: null },
    { id: 'hours-pusat-6', office_location_id: 'office-pusat', day_of_week: 6, is_closed: true, open_time: null, close_time: null }
  ];

  // Buat riwayat presensi beberapa hari kerja ke belakang (tanpa hari ini)
  const attendances: Attendance[] = [];
  const weekdayDates: Date[] = [];
  for (let i = 1; i <= 10 && weekdayDates.length < 6; i++) {
    const d = addDays(now, -i);
    const day = d.getDay();
    if (day !== 0 && day !== 6) weekdayDates.push(d);
  }
  weekdayDates.reverse().forEach((d, idx) => {
    const date = todayIso(d);
    const lateMin = idx === 2 ? 25 : 0;
    const checkInAt = isoAt(d, 8, 5 + lateMin);
    const checkOutAt = idx === 4 ? isoAt(d, 16, 20) : isoAt(d, 17, 5);
    attendances.push({
      id: `att-seed-${date}-budi`,
      employee_id: 'user-karyawan',
      shift_id: 'shift-reguler',
      office_location_id: 'office-pusat',
      attendance_date: date,
      check_in_at: checkInAt,
      check_out_at: checkOutAt,
      check_in_lat: -6.20001,
      check_in_lon: 106.81665,
      check_in_accuracy: 12,
      check_in_distance_m: 4.2,
      check_out_lat: -6.20002,
      check_out_lon: 106.81667,
      check_out_accuracy: 15,
      check_out_distance_m: 3.1,
      status: idx === 4 ? 'pulang_cepat' : lateMin > 0 ? 'terlambat' : 'hadir_tepat_waktu',
      check_in_geofence: 'dalam_radius',
      check_out_geofence: 'dalam_radius',
      late_minutes: lateMin,
      early_leave_minutes: idx === 4 ? 40 : 0,
      is_mock_location: false
    });
    if (idx === 0) {
      attendances.push({
        id: `att-seed-${date}-rina`,
        employee_id: 'user-karyawan-2',
        shift_id: 'shift-reguler',
        office_location_id: 'office-pusat',
        attendance_date: date,
        check_in_at: isoAt(d, 8, 2),
        check_out_at: isoAt(d, 17, 3),
        status: 'hadir_tepat_waktu',
        check_in_geofence: 'dalam_radius',
        check_out_geofence: 'dalam_radius',
        late_minutes: 0,
        early_leave_minutes: 0,
        is_mock_location: false
      });
    }
  });

  const nextWeek = addDays(now, 7);
  const nextWeek2 = addDays(now, 8);

  const leaveRequests: LeaveRequest[] = [
    {
      id: 'leave-seed-1',
      employee_id: 'user-karyawan',
      leave_type: 'cuti_tahunan',
      start_date: todayIso(nextWeek),
      end_date: todayIso(nextWeek2),
      half_day: false,
      total_days: 2,
      reason: 'Keperluan keluarga di luar kota',
      status: 'pending_kabag',
      created_at: now.toISOString()
    }
  ];

  const overtimeRequests: OvertimeRequest[] = [
    {
      id: 'ot-seed-1',
      employee_id: 'user-karyawan',
      work_date: todayIso(addDays(now, -1)),
      start_time: '17:00',
      end_time: '19:30',
      duration_minutes: 150,
      description: 'Menyelesaikan laporan bulanan',
      status: 'pending_kabag',
      created_at: now.toISOString()
    }
  ];

  const corrections: AttendanceCorrection[] = [];

  const holidays: Holiday[] = [
    { id: 'hol-1', holiday_date: '2026-01-01', name: 'Tahun Baru 2026', is_active: true },
    { id: 'hol-2', holiday_date: '2026-08-17', name: 'Hari Kemerdekaan RI', is_active: true },
    { id: 'hol-3', holiday_date: '2026-12-25', name: 'Hari Raya Natal', is_active: true }
  ];

  const announcements: Announcement[] = [
    {
      id: 'ann-seed-1',
      title: 'Selamat datang di Presensi Karyawan',
      content: 'Aplikasi presensi sudah aktif. Presensi masuk dan pulang setiap hari kerja. Mode demo memakai data lokal di perangkat.',
      target_role: null,
      is_active: true,
      created_at: now.toISOString()
    },
    {
      id: 'ann-seed-2',
      title: 'Info Libur Nasional',
      content: 'Tanggal merah tidak dihitung sebagai mangkir (Alpha). Cek daftar libur di menu HRD.',
      target_role: 'employee',
      is_active: true,
      created_at: now.toISOString()
    }
  ];

  // Pastikan tidak ada presensi hari ini agar tombol absen bisa diuji
  const filtered = attendances.filter((a) => a.attendance_date !== today);

  return {
    departments: [deptUmum, deptKeu, deptOps],
    profiles,
    shifts,
    officeLocations,
    branchOperatingHours,
    attendances: filtered,
    leaveRequests,
    overtimeRequests,
    corrections,
    holidays,
    announcements
  };
}

function normalizeDb(db: DemoDb): DemoDb {
  let changed = false;
  if (!Array.isArray(db.branchOperatingHours)) {
    db.branchOperatingHours = [];
    changed = true;
  }
  if (!Array.isArray(db.officeLocations)) db.officeLocations = [];
  db.officeLocations = db.officeLocations.map((o) => {
    if (o.category) return o;
    changed = true;
    return { ...o, category: /pusat/i.test(o.name) ? 'pusat' : 'cabang' };
  });
  if (!Array.isArray(db.profiles)) db.profiles = [];
  db.profiles = db.profiles.map((p) => {
    const placement_type = p.placement_type ?? 'pusat';
    if (!p.placement_type) changed = true;
    let office_location_id = p.office_location_id ?? null;
    if (!office_location_id) {
      office_location_id =
        db.officeLocations.find((o) => o.category === placement_type && o.is_active)?.id ??
        db.officeLocations[0]?.id ??
        null;
      changed = true;
    }
    if (placement_type === p.placement_type && office_location_id === p.office_location_id) return p;
    return { ...p, placement_type, office_location_id };
  });
  if (changed) saveDb(db);
  return db;
}

export function loadDb(): DemoDb {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) return normalizeDb(JSON.parse(raw) as DemoDb);
  } catch {
    // abaikan, buat ulang
  }
  const db = seedDb();
  saveDb(db);
  return db;
}

export function saveDb(db: DemoDb): void {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    // storage penuh: abaikan pada mode demo
  }
}

export function getDemoUserId(): string | null {
  return localStorage.getItem(USER_KEY);
}

export function setDemoUserId(id: string | null): void {
  if (id) localStorage.setItem(USER_KEY, id);
  else localStorage.removeItem(USER_KEY);
}
