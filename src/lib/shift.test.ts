import { describe, expect, it } from 'vitest';
import type { Profile, Shift, ShiftRule } from '@/types';
import { resolveShiftForProfile } from '@/lib/shift';

const reguler: Shift = {
  id: 'shift-reguler',
  name: 'Shift Reguler',
  start_time: '08:00:00',
  end_time: '17:00:00',
  late_tolerance_minutes: 15,
  is_default: true
};

const pagi: Shift = {
  id: 'shift-pagi',
  name: 'Shift Pagi',
  start_time: '07:00:00',
  end_time: '16:00:00',
  late_tolerance_minutes: 15,
  is_default: false
};

const baseProfile: Pick<Profile, 'department_id' | 'section' | 'position'> = {
  department_id: 'dept-keu',
  section: 'Akuntansi',
  position: 'Staf Keuangan'
};

describe('resolveShiftForProfile', () => {
  it('memakai shift default bila tidak ada aturan', () => {
    expect(resolveShiftForProfile(baseProfile, [reguler, pagi], [])).toEqual(reguler);
  });

  it('mencocokkan divisi, bagian, dan jabatan tanpa peduli huruf besar/kecil', () => {
    const rule: ShiftRule = {
      id: 'r1',
      shift_id: 'shift-pagi',
      department_id: 'dept-keu',
      section: '  akuntansi ',
      position: 'staf keuangan'
    };
    expect(resolveShiftForProfile(baseProfile, [reguler, pagi], [rule])).toEqual(pagi);
  });

  it('aturan paling spesifik menang atas aturan divisi saja', () => {
    const rules: ShiftRule[] = [
      { id: 'r-divisi', shift_id: 'shift-pagi', department_id: 'dept-keu' },
      { id: 'r-lengkap', shift_id: 'shift-reguler', department_id: 'dept-keu', section: 'Akuntansi', position: 'Staf Keuangan' }
    ];
    expect(resolveShiftForProfile(baseProfile, [reguler, pagi], rules)).toEqual(reguler);
  });

  it('mengabaikan aturan yang tidak cocok dengan divisi', () => {
    const rule: ShiftRule = {
      id: 'r1',
      shift_id: 'shift-pagi',
      department_id: 'dept-ops',
      section: 'Akuntansi'
    };
    expect(resolveShiftForProfile(baseProfile, [reguler, pagi], [rule])).toEqual(reguler);
  });

  it('karyawan tanpa bagian tidak cocok dengan aturan yang mensyaratkan bagian', () => {
    const rule: ShiftRule = {
      id: 'r1',
      shift_id: 'shift-pagi',
      department_id: 'dept-keu',
      section: 'Akuntansi'
    };
    const tanpaBagian = { ...baseProfile, section: null };
    expect(resolveShiftForProfile(tanpaBagian, [reguler, pagi], [rule])).toEqual(reguler);
  });

  it('memakai aturan terbaru bila tingkat kekhususan sama', () => {
    const rules: ShiftRule[] = [
      { id: 'lama', shift_id: 'shift-pagi', department_id: 'dept-keu', updated_at: '2026-01-01T00:00:00Z' },
      { id: 'baru', shift_id: 'shift-reguler', department_id: 'dept-keu', updated_at: '2026-02-01T00:00:00Z' }
    ];
    expect(resolveShiftForProfile(baseProfile, [reguler, pagi], rules)).toEqual(reguler);
  });
});
