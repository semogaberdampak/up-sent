import type { Profile, Shift, ShiftRule } from '@/types';

function normalizeKey(value?: string | null): string {
  return (value ?? '').trim().toLowerCase();
}

/**
 * Pilih shift otomatis untuk karyawan berdasarkan divisi, bagian, dan jabatan.
 * Aturan paling spesifik menang (jumlah kriteria terisi terbanyak), lalu aturan terbaru.
 * Jika tidak ada aturan yang cocok, pakai shift default.
 * Logika ini sama dengan public.attendance_pick_shift() di database.
 */
export function resolveShiftForProfile(
  profile: Pick<Profile, 'department_id' | 'section' | 'position'>,
  shifts: Shift[],
  rules: ShiftRule[]
): Shift | null {
  const matched = rules
    .map((rule) => {
      const shift = shifts.find((s) => s.id === rule.shift_id);
      if (!shift) return null;
      if (rule.department_id && rule.department_id !== profile.department_id) return null;
      if (rule.section && normalizeKey(rule.section) !== normalizeKey(profile.section)) return null;
      if (rule.position && normalizeKey(rule.position) !== normalizeKey(profile.position)) return null;
      const specificity =
        (rule.department_id ? 1 : 0) + (rule.section ? 1 : 0) + (rule.position ? 1 : 0);
      return { shift, specificity, updatedAt: rule.updated_at ?? '' };
    })
    .filter((x): x is { shift: Shift; specificity: number; updatedAt: string } => x !== null);

  matched.sort((a, b) => b.specificity - a.specificity || b.updatedAt.localeCompare(a.updatedAt));
  if (matched.length > 0) return matched[0].shift;
  return shifts.find((s) => s.is_default) ?? shifts[0] ?? null;
}
