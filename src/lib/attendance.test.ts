import { describe, expect, it } from 'vitest';
import {
  calcEarlyLeaveMinutes,
  calcLateMinutes,
  statusCheckIn,
  statusCheckOut,
  toMinutes,
  todayIso
} from './attendance';

function at(hour: number, minute: number): Date {
  return new Date(2026, 0, 5, hour, minute, 0, 0);
}

const shift8 = { start_time: '08:00', late_tolerance_minutes: 15 };
const shift8NoTolerance = { start_time: '08:00', late_tolerance_minutes: 0 };
const shift8Seconds = { start_time: '08:00:00', late_tolerance_minutes: 15 };
const shift17 = { end_time: '17:00' };

describe('toMinutes', () => {
  it('mengubah jam dan menit menjadi total menit', () => {
    expect(toMinutes(at(0, 0))).toBe(0);
    expect(toMinutes(at(8, 30))).toBe(510);
    expect(toMinutes(at(23, 59))).toBe(1439);
  });
});

describe('calcLateMinutes', () => {
  it('mengembalikan 0 saat datang sebelum jam masuk', () => {
    expect(calcLateMinutes(at(7, 30), shift8)).toBe(0);
  });

  it('mengembalikan 0 tepat saat jam masuk', () => {
    expect(calcLateMinutes(at(8, 0), shift8)).toBe(0);
  });

  it('masih 0 di dalam toleransi', () => {
    expect(calcLateMinutes(at(8, 10), shift8)).toBe(0);
    expect(calcLateMinutes(at(8, 15), shift8)).toBe(0);
  });

  it('menghitung terlambat setelah melewati toleransi', () => {
    expect(calcLateMinutes(at(8, 16), shift8)).toBe(1);
    expect(calcLateMinutes(at(9, 0), shift8)).toBe(45);
  });

  it('toleransi 0 berarti telat mulai menit pertama', () => {
    expect(calcLateMinutes(at(8, 1), shift8NoTolerance)).toBe(1);
    expect(calcLateMinutes(at(8, 0), shift8NoTolerance)).toBe(0);
  });

  it('menerima format HH:mm:ss', () => {
    expect(calcLateMinutes(at(8, 20), shift8Seconds)).toBe(5);
  });

  it('menghitung keterlambatan lebih dari satu jam', () => {
    expect(calcLateMinutes(at(10, 30), shift8NoTolerance)).toBe(150);
  });
});

describe('calcEarlyLeaveMinutes', () => {
  it('mengembalikan 0 saat pulang tepat waktu atau lebih lambat', () => {
    expect(calcEarlyLeaveMinutes(at(17, 0), shift17)).toBe(0);
    expect(calcEarlyLeaveMinutes(at(17, 30), shift17)).toBe(0);
  });

  it('menghitung menit pulang cepat', () => {
    expect(calcEarlyLeaveMinutes(at(16, 59), shift17)).toBe(1);
    expect(calcEarlyLeaveMinutes(at(16, 0), shift17)).toBe(60);
    expect(calcEarlyLeaveMinutes(at(8, 0), shift17)).toBe(540);
  });

  it('menerima format HH:mm:ss', () => {
    expect(calcEarlyLeaveMinutes(at(16, 45), { end_time: '17:00:00' })).toBe(15);
  });
});

describe('statusCheckIn', () => {
  it('hadir tepat waktu bila tidak terlambat', () => {
    expect(statusCheckIn(0)).toBe('hadir_tepat_waktu');
  });

  it('terlambat bila menit terlambat lebih dari 0', () => {
    expect(statusCheckIn(1)).toBe('terlambat');
  });

  it('nilai negatif dianggap tidak terlambat', () => {
    expect(statusCheckIn(-5)).toBe('hadir_tepat_waktu');
  });
});

describe('statusCheckOut', () => {
  it('mempertahankan status terlambat bila pulang tepat waktu', () => {
    expect(statusCheckOut(0, 'terlambat')).toBe('terlambat');
  });

  it('mempertahankan hadir tepat waktu bila pulang tepat waktu', () => {
    expect(statusCheckOut(0, 'hadir_tepat_waktu')).toBe('hadir_tepat_waktu');
  });

  it('pulang cepat menimpa status lain', () => {
    expect(statusCheckOut(1, 'hadir_tepat_waktu')).toBe('pulang_cepat');
    expect(statusCheckOut(1, 'terlambat')).toBe('pulang_cepat');
    expect(statusCheckOut(5, 'dinas_luar')).toBe('pulang_cepat');
  });

  it('mempertahankan status dinas luar dan alpha bila tidak pulang cepat', () => {
    expect(statusCheckOut(0, 'dinas_luar')).toBe('dinas_luar');
    expect(statusCheckOut(0, 'alpha')).toBe('alpha');
  });
});

describe('todayIso', () => {
  it('memformat tanggal lokal sebagai YYYY-MM-DD dengan nol di depan', () => {
    expect(todayIso(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(todayIso(new Date(2026, 8, 9, 0, 0))).toBe('2026-09-09');
    expect(todayIso(new Date(2026, 11, 31, 12, 0))).toBe('2026-12-31');
  });

  it('memakai tanggal hari ini bila tanpa argumen', () => {
    expect(todayIso()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
