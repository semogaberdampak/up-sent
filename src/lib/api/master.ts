import type {
  Announcement,
  BranchOperatingHour,
  Holiday,
  OfficeLocation,
  Profile,
  Role,
  Shift,
  ShiftRule
} from '@/types';
import { supabase, isSupabaseEnabled } from '@/lib/supabase';
import { loadDb, saveDb, newId } from '@/lib/demoStore';
import {
  ANNOUNCEMENT_COLUMNS,
  BRANCH_HOURS_COLUMNS,
  HOLIDAY_COLUMNS,
  OFFICE_COLUMNS,
  PAGE_SIZE,
  PROFILE_SELECT,
  SHIFT_COLUMNS,
  SHIFT_RULE_COLUMNS,
  withDepartment
} from './shared';

/* ---------------- KARYAWAN (MASTER DATA HRD) ---------------- */

/** Semua karyawan (dipakai untuk hitungan/bukan daftar berhalaman). */
export async function listEmployees(): Promise<Profile[]> {
  if (isSupabaseEnabled && supabase) {
    const { data, error } = await supabase.from('profiles').select(PROFILE_SELECT).order('full_name');
    if (error) throw new Error(error.message);
    return (data as unknown as Profile[]) ?? [];
  }
  const db = loadDb();
  return db.profiles.map((p) => withDepartment(p, db)).sort((a, b) => a.full_name.localeCompare(b.full_name));
}

/** Daftar karyawan dengan pagination untuk tampilan HRD. */
export async function listEmployeesPage(page = 0, pageSize = PAGE_SIZE): Promise<Profile[]> {
  const from = page * pageSize;
  const to = from + pageSize - 1;

  if (isSupabaseEnabled && supabase) {
    const { data, error } = await supabase
      .from('profiles')
      .select(PROFILE_SELECT)
      .order('full_name')
      .order('id')
      .range(from, to);
    if (error) throw new Error(error.message);
    return (data as unknown as Profile[]) ?? [];
  }
  const db = loadDb();
  return db.profiles
    .map((p) => withDepartment(p, db))
    .sort((a, b) => a.full_name.localeCompare(b.full_name))
    .slice(from, from + pageSize);
}

export interface EmployeeUpdate {
  role: Role;
  department_id: string | null;
  section: string | null;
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
        section: input.section?.trim() || null,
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
    section: input.section?.trim() || null,
    placement_type: input.placement_type,
    office_location_id: input.office_location_id,
    position: input.position.trim(),
    leave_quota: input.leave_quota,
    is_active: input.is_active
  });
  saveDb(db);
}

/* ---------------- MASTER DATA HRD ---------------- */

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
    const { data, error } = await supabase.from('office_locations').select(OFFICE_COLUMNS).order('created_at');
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
    const { data, error } = await supabase
      .from('announcements')
      .select(ANNOUNCEMENT_COLUMNS)
      .order('created_at', { ascending: false });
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
    const { data, error } = await supabase.from('holidays').select(HOLIDAY_COLUMNS).order('holiday_date');
    if (error) throw new Error(error.message);
    return (data as Holiday[]) ?? [];
  }
  return [...loadDb().holidays].sort((a, b) => a.holiday_date.localeCompare(b.holiday_date));
}

export async function listShifts(): Promise<Shift[]> {
  if (isSupabaseEnabled && supabase) {
    const { data, error } = await supabase.from('shifts').select(SHIFT_COLUMNS).order('name');
    if (error) throw new Error(error.message);
    return (data as Shift[]) ?? [];
  }
  return loadDb().shifts;
}

export async function listBranchOperatingHours(): Promise<BranchOperatingHour[]> {
  if (isSupabaseEnabled && supabase) {
    const { data, error } = await supabase
      .from('branch_operating_hours')
      .select(BRANCH_HOURS_COLUMNS)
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

export async function listShiftRules(): Promise<ShiftRule[]> {
  if (isSupabaseEnabled && supabase) {
    const { data, error } = await supabase
      .from('shift_rules')
      .select(SHIFT_RULE_COLUMNS)
      .order('updated_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as ShiftRule[]) ?? [];
  }
  return [...(loadDb().shiftRules ?? [])].sort((a, b) =>
    (b.updated_at ?? '').localeCompare(a.updated_at ?? '')
  );
}

export type ShiftRuleInput = {
  id?: string;
  shift_id: string;
  department_id: string | null;
  section: string | null;
  position: string | null;
};

function normalizeShiftRule(input: ShiftRuleInput): ShiftRuleInput {
  const cleaned: ShiftRuleInput = {
    ...input,
    department_id: input.department_id || null,
    section: input.section?.trim() || null,
    position: input.position?.trim() || null
  };
  if (!cleaned.shift_id) throw new Error('Pilih shift untuk aturan ini.');
  if (!cleaned.department_id && !cleaned.section && !cleaned.position) {
    throw new Error('Isi minimal satu: divisi, bagian, atau jabatan.');
  }
  return cleaned;
}

export async function saveShiftRule(input: ShiftRuleInput): Promise<void> {
  const payload = normalizeShiftRule(input);
  if (isSupabaseEnabled && supabase) {
    const row = {
      shift_id: payload.shift_id,
      department_id: payload.department_id,
      section: payload.section,
      position: payload.position,
      updated_at: new Date().toISOString()
    };
    const { error } = payload.id
      ? await supabase.from('shift_rules').update(row).eq('id', payload.id)
      : await supabase.from('shift_rules').insert(row);
    if (error) throw new Error(error.message);
    return;
  }
  const db = loadDb();
  if (!Array.isArray(db.shiftRules)) db.shiftRules = [];
  if (payload.id) {
    const idx = db.shiftRules.findIndex((r) => r.id === payload.id);
    if (idx >= 0) {
      db.shiftRules[idx] = {
        ...db.shiftRules[idx],
        shift_id: payload.shift_id,
        department_id: payload.department_id,
        section: payload.section,
        position: payload.position,
        updated_at: new Date().toISOString()
      };
    }
  } else {
    db.shiftRules.push({
      id: newId('rule'),
      shift_id: payload.shift_id,
      department_id: payload.department_id,
      section: payload.section,
      position: payload.position,
      updated_at: new Date().toISOString()
    });
  }
  saveDb(db);
}

export async function deleteShiftRule(id: string): Promise<void> {
  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from('shift_rules').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const db = loadDb();
  db.shiftRules = (db.shiftRules ?? []).filter((r) => r.id !== id);
  saveDb(db);
}

export async function saveShift(input: Omit<Shift, 'id'> & { id?: string }): Promise<void> {
  if (!input.name.trim()) throw new Error('Nama shift wajib diisi.');
  if (isSupabaseEnabled && supabase) {
    if (input.is_default) {
      const clear = await supabase
        .from('shifts')
        .update({ is_default: false })
        .neq('id', input.id ?? '00000000-0000-0000-0000-000000000000');
      if (clear.error) throw new Error(clear.error.message);
    }
    const { error } = input.id
      ? await supabase.from('shifts').update(input).eq('id', input.id)
      : await supabase.from('shifts').insert(input);
    if (error) throw new Error(error.message);
    return;
  }
  const db = loadDb();
  if (input.is_default) db.shifts = db.shifts.map((s) => ({ ...s, is_default: false }));
  if (input.id) {
    const idx = db.shifts.findIndex((s) => s.id === input.id);
    if (idx >= 0) db.shifts[idx] = { ...input, id: input.id };
  } else {
    db.shifts.push({ ...input, id: newId('shift') });
  }
  saveDb(db);
}
