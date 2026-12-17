import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Clock3, Pencil, Plus, Save, Trash2, Workflow } from 'lucide-react';
import type { BranchOperatingHour, OfficeLocation, Shift, ShiftRule } from '@/types';
import {
  deleteShiftRule,
  listBranchOperatingHours,
  listDepartments,
  listOfficeLocations,
  listShiftRules,
  listShifts,
  saveBranchOperatingHours,
  saveShift,
  saveShiftRule,
  type ShiftRuleInput
} from '@/lib/api';
import { InlineSpinner } from '@/components/ui/Spinner';
import { Modal } from '@/components/ui/Modal';

interface ShiftForm {
  id?: string;
  name: string;
  start_time: string;
  end_time: string;
  late_tolerance_minutes: number;
  is_default: boolean;
}

const EMPTY: ShiftForm = {
  name: '',
  start_time: '08:00',
  end_time: '17:00',
  late_tolerance_minutes: 15,
  is_default: false
};

const DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];

interface DayRow {
  day_of_week: number;
  is_closed: boolean;
  open_time: string;
  close_time: string;
}

function toHHMM(t: string): string {
  return t.slice(0, 5);
}

function rowsForOffice(officeId: string, saved: BranchOperatingHour[]): DayRow[] {
  return DAYS.map((_, day) => {
    const found = saved.find((h) => h.office_location_id === officeId && h.day_of_week === day);
    if (found) {
      return {
        day_of_week: day,
        is_closed: found.is_closed,
        open_time: found.open_time ? toHHMM(found.open_time) : '08:00',
        close_time: found.close_time ? toHHMM(found.close_time) : '17:00'
      };
    }
    return {
      day_of_week: day,
      is_closed: day === 6,
      open_time: '08:00',
      close_time: '17:00'
    };
  });
}

const NO_FOLLOW: (number | null)[] = Array.from({ length: 7 }, () => null);

const EMPTY_RULE: ShiftRuleInput = {
  shift_id: '',
  department_id: null,
  section: null,
  position: null
};

export function ShiftSection() {
  const [list, setList] = useState<Shift[]>([]);
  const [form, setForm] = useState<ShiftForm>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [shiftFormOpen, setShiftFormOpen] = useState(false);

  const [offices, setOffices] = useState<OfficeLocation[]>([]);
  const [allHours, setAllHours] = useState<BranchOperatingHour[]>([]);
  const [selectedOffice, setSelectedOffice] = useState('');
  const [hours, setHours] = useState<DayRow[]>(() => rowsForOffice('', []));
  const [follow, setFollow] = useState<(number | null)[]>(NO_FOLLOW);
  const [hoursLoading, setHoursLoading] = useState(true);
  const [hoursSaving, setHoursSaving] = useState(false);
  const [hoursError, setHoursError] = useState('');
  const [hoursSuccess, setHoursSuccess] = useState('');
  const [hoursOpen, setHoursOpen] = useState(false);

  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [rules, setRules] = useState<ShiftRule[]>([]);
  const [ruleForm, setRuleForm] = useState<ShiftRuleInput>(EMPTY_RULE);
  const [ruleFormOpen, setRuleFormOpen] = useState(false);
  const [ruleSaving, setRuleSaving] = useState(false);
  const [ruleError, setRuleError] = useState('');
  const [deletingRule, setDeletingRule] = useState<ShiftRule | null>(null);
  const [ruleDeleting, setRuleDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setHoursLoading(true);
    try {
      const [shifts, officesData, hoursData, depts, ruleData] = await Promise.all([
        listShifts(),
        listOfficeLocations(),
        listBranchOperatingHours(),
        listDepartments(),
        listShiftRules()
      ]);
      setList(shifts);
      setOffices(officesData);
      setAllHours(hoursData);
      setDepartments(depts);
      setRules(ruleData);
      setSelectedOffice((current) => {
        if (current && officesData.some((o) => o.id === current)) return current;
        return officesData.find((o) => o.category === 'cabang')?.id ?? officesData[0]?.id ?? '';
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat shift.');
    } finally {
      setLoading(false);
      setHoursLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setHours(rowsForOffice(selectedOffice, allHours));
    setFollow(NO_FOLLOW);
  }, [selectedOffice, allHours]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!form.name.trim()) return setError('Nama shift wajib diisi.');
    if (!form.start_time || !form.end_time) return setError('Jam mulai dan selesai wajib diisi.');
    if (form.start_time === form.end_time) return setError('Jam mulai dan selesai tidak boleh sama.');
    if (form.late_tolerance_minutes < 0) return setError('Toleransi keterlambatan tidak boleh negatif.');
    setSaving(true);
    try {
      await saveShift({
        id: form.id,
        name: form.name.trim(),
        start_time: `${toHHMM(form.start_time)}:00`,
        end_time: `${toHHMM(form.end_time)}:00`,
        late_tolerance_minutes: form.late_tolerance_minutes,
        is_default: form.is_default
      });
      setSuccess(form.id ? 'Shift diperbarui.' : 'Shift ditambahkan.');
      setForm(EMPTY);
      setShiftFormOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan shift.');
    } finally {
      setSaving(false);
    }
  };

  const openShiftCreate = () => {
    setForm(EMPTY);
    setError('');
    setSuccess('');
    setShiftFormOpen(true);
  };

  const openShiftEdit = (s: Shift) => {
    setForm({
      id: s.id,
      name: s.name,
      start_time: toHHMM(s.start_time),
      end_time: toHHMM(s.end_time),
      late_tolerance_minutes: s.late_tolerance_minutes,
      is_default: s.is_default
    });
    setError('');
    setSuccess('');
    setShiftFormOpen(true);
  };

  const closeShiftForm = () => {
    setShiftFormOpen(false);
    setForm(EMPTY);
    setError('');
  };

  const openRuleCreate = () => {
    setRuleForm({
      ...EMPTY_RULE,
      shift_id: list.find((s) => s.is_default)?.id ?? list[0]?.id ?? ''
    });
    setRuleError('');
    setSuccess('');
    setRuleFormOpen(true);
  };

  const openRuleEdit = (rule: ShiftRule) => {
    setRuleForm({
      id: rule.id,
      shift_id: rule.shift_id,
      department_id: rule.department_id ?? null,
      section: rule.section ?? null,
      position: rule.position ?? null
    });
    setRuleError('');
    setSuccess('');
    setRuleFormOpen(true);
  };

  const closeRuleForm = () => {
    setRuleFormOpen(false);
    setRuleError('');
  };

  const handleSaveRule = async (e: FormEvent) => {
    e.preventDefault();
    setRuleError('');
    setSuccess('');
    setRuleSaving(true);
    try {
      await saveShiftRule(ruleForm);
      setSuccess(ruleForm.id ? 'Aturan alokasi shift diperbarui.' : 'Aturan alokasi shift ditambahkan.');
      setRuleFormOpen(false);
      setRules(await listShiftRules());
    } catch (err) {
      setRuleError(err instanceof Error ? err.message : 'Gagal menyimpan aturan shift.');
    } finally {
      setRuleSaving(false);
    }
  };

  const handleDeleteRule = async () => {
    if (!deletingRule) return;
    setRuleDeleting(true);
    setRuleError('');
    setSuccess('');
    try {
      await deleteShiftRule(deletingRule.id);
      setDeletingRule(null);
      setSuccess('Aturan alokasi shift dihapus.');
      setRules(await listShiftRules());
    } catch (err) {
      setRuleError(err instanceof Error ? err.message : 'Gagal menghapus aturan shift.');
    } finally {
      setRuleDeleting(false);
    }
  };

  const ruleSummary = (rule: ShiftRule): string => {
    const parts: string[] = [];
    const dept = departments.find((d) => d.id === rule.department_id);
    if (dept) parts.push(`Divisi ${dept.name}`);
    if (rule.section) parts.push(`Bagian ${rule.section}`);
    if (rule.position) parts.push(`Jabatan ${rule.position}`);
    return parts.length > 0 ? parts.join(' • ') : 'Semua karyawan';
  };

  const openHours = () => {
    setHoursError('');
    setHoursSuccess('');
    setHoursOpen(true);
  };

  // Saat modal hapus dibuka, bersihkan error aturan dari percobaan sebelumnya.
  const askDeleteRule = (rule: ShiftRule) => {
    setRuleError('');
    setDeletingRule(rule);
  };

  const closeHours = () => {
    setHoursOpen(false);
    setHoursError('');
  };

  // Jam efektif: hari yang dicentang "Sama dengan" mengikuti jam hari sumbernya.
  const effectiveHours = useMemo(() => {
    const resolve = (index: number, depth = 0): DayRow => {
      const source = follow[index];
      if (source !== null && source < index && depth < 7) {
        return { ...resolve(source, depth + 1), day_of_week: index };
      }
      return hours[index];
    };
    return hours.map((_, index) => resolve(index));
  }, [hours, follow]);

  const updateDay = (index: number, patch: Partial<DayRow>) => {
    setHours((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const handleSelectOffice = (officeId: string) => {
    setSelectedOffice(officeId);
    setHoursError('');
    setHoursSuccess('');
  };

  const toggleFollow = (index: number, checked: boolean) => {
    setFollow((prev) => prev.map((v, i) => (i === index ? (checked ? index - 1 : null) : v)));
  };

  const setFollowSource = (index: number, source: number) => {
    setFollow((prev) => prev.map((v, i) => (i === index ? source : v)));
  };

  const handleSaveHours = async (e: FormEvent) => {
    e.preventDefault();
    setHoursError('');
    setHoursSuccess('');
    if (!selectedOffice) return setHoursError('Pilih lokasi atau cabang terlebih dahulu.');
    for (const row of effectiveHours) {
      if (!row.is_closed) {
        if (!row.open_time || !row.close_time) {
          return setHoursError(`Jam buka dan jam tutup hari ${DAYS[row.day_of_week]} wajib diisi.`);
        }
        if (row.open_time === row.close_time) {
          return setHoursError(`Jam buka dan jam tutup hari ${DAYS[row.day_of_week]} tidak boleh sama.`);
        }
      }
    }
    setHoursSaving(true);
    try {
      await saveBranchOperatingHours(
        selectedOffice,
        effectiveHours.map((row) => ({
          day_of_week: row.day_of_week,
          is_closed: row.is_closed,
          open_time: row.is_closed ? null : row.open_time,
          close_time: row.is_closed ? null : row.close_time
        }))
      );
      const refreshed = await listBranchOperatingHours();
      setAllHours(refreshed);
      setHoursSuccess('Jam operasional cabang tersimpan.');
      setHoursOpen(false);
    } catch (err) {
      setHoursError(err instanceof Error ? err.message : 'Gagal menyimpan jam operasional.');
    } finally {
      setHoursSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {success && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}
      {error && !shiftFormOpen && !ruleFormOpen && !deletingRule && !hoursOpen && (
        <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>
      )}

      <button type="button" className="btn-primary btn-sm w-full" onClick={openShiftCreate}>
        <Plus className="h-4 w-4" /> Tambah Shift
      </button>

      <Modal
        open={shiftFormOpen}
        onClose={closeShiftForm}
        title={form.id ? 'Edit Shift' : 'Tambah Shift'}
        description="Atur jam kerja dan toleransi keterlambatan."
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label className="label" htmlFor="shift-name">Nama shift</label>
          <input id="shift-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Shift Pagi" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="shift-start">Jam masuk</label>
            <input id="shift-start" type="time" className="input" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="shift-end">Jam pulang</label>
            <input id="shift-end" type="time" className="input" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="shift-tol">Toleransi terlambat (menit)</label>
          <input
            id="shift-tol"
            type="number"
            min={0}
            className="input"
            value={form.late_tolerance_minutes}
            onChange={(e) => setForm({ ...form, late_tolerance_minutes: Number(e.target.value) })}
          />
        </div>
        <label className="check-row">
          <input type="checkbox" checked={form.is_default} onChange={(e) => setForm({ ...form, is_default: e.target.checked })} />
          Jadikan shift default
        </label>

          {error && <p className="error-text">{error}</p>}

          <div className="flex gap-2">
            <button type="submit" className="btn-primary btn-sm flex-1" disabled={saving}>
              {saving ? <InlineSpinner /> : form.id ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {form.id ? 'Simpan Perubahan' : 'Tambah Shift'}
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={closeShiftForm} disabled={saving}>
              Batal
            </button>
          </div>
        </form>
      </Modal>

      {loading ? (
        <div className="skeleton h-20 w-full" />
      ) : (
        <div className="space-y-2">
          {list.map((s) => (
            <div key={s.id} className="card flex items-start justify-between gap-2 p-3">
              <div>
                <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <Clock3 className="h-4 w-4 text-brand-700" /> {s.name}
                  {s.is_default && <span className="badge bg-brand-100 text-brand-800">Default</span>}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {toHHMM(s.start_time)} – {toHHMM(s.end_time)} • toleransi {s.late_tolerance_minutes} menit
                </p>
              </div>
              <button
                type="button"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-all duration-150 active:scale-95"
                onClick={() => openShiftEdit(s)}
                aria-label="Edit shift"
              >
                <Pencil className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="card space-y-3">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Workflow className="h-4 w-4 text-brand-700" /> Alokasi Shift Otomatis
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Shift karyawan dipilih otomatis dari divisi, bagian, dan jabatan. Aturan paling spesifik dipakai lebih dulu;
            jika tidak ada yang cocok, dipakai shift default.
          </p>
        </div>
        <button type="button" className="btn-secondary btn-sm w-full" onClick={openRuleCreate} disabled={list.length === 0}>
          <Plus className="h-4 w-4" /> Tambah Aturan Shift
        </button>
        {list.length === 0 && (
          <p className="text-xs text-amber-700">Buat minimal satu shift sebelum menambah aturan.</p>
        )}
        {rules.length === 0 ? (
          <p className="text-xs text-slate-500">Belum ada aturan. Semua karyawan memakai shift default.</p>
        ) : (
          <div className="space-y-2">
            {rules.map((rule) => {
              const shift = list.find((s) => s.id === rule.shift_id);
              return (
                <div key={rule.id} className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      {shift ? shift.name : 'Shift tidak ditemukan'}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">{ruleSummary(rule)}</p>
                    {shift && (
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {toHHMM(shift.start_time)} – {toHHMM(shift.end_time)} • toleransi {shift.late_tolerance_minutes} menit
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-all duration-150 active:scale-95"
                      onClick={() => openRuleEdit(rule)}
                      aria-label="Edit aturan shift"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-red-200 text-red-600 transition-all duration-150 active:scale-95"
                      onClick={() => askDeleteRule(rule)}
                      aria-label="Hapus aturan shift"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={ruleFormOpen}
        onClose={() => {
          if (!ruleSaving) closeRuleForm();
        }}
        title={ruleForm.id ? 'Edit Aturan Shift' : 'Tambah Aturan Shift'}
        description="Pilih shift dan syarat divisi, bagian, atau jabatan."
        size="sm"
        busy={ruleSaving}
      >
        <form onSubmit={handleSaveRule} className="space-y-4" noValidate>
          <div>
            <label className="label" htmlFor="rule-shift">Shift</label>
            <select
              id="rule-shift"
              className="input"
              value={ruleForm.shift_id}
              onChange={(e) => setRuleForm({ ...ruleForm, shift_id: e.target.value })}
            >
              <option value="">- Pilih shift -</option>
              {list.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({toHHMM(s.start_time)}–{toHHMM(s.end_time)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="rule-dept">Divisi</label>
            <select
              id="rule-dept"
              className="input"
              value={ruleForm.department_id ?? ''}
              onChange={(e) => setRuleForm({ ...ruleForm, department_id: e.target.value || null })}
            >
              <option value="">Semua divisi</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="rule-section">Bagian</label>
            <input
              id="rule-section"
              className="input"
              value={ruleForm.section ?? ''}
              onChange={(e) => setRuleForm({ ...ruleForm, section: e.target.value || null })}
              placeholder="Kosongkan = semua bagian"
            />
          </div>
          <div>
            <label className="label" htmlFor="rule-position">Jabatan</label>
            <input
              id="rule-position"
              className="input"
              value={ruleForm.position ?? ''}
              onChange={(e) => setRuleForm({ ...ruleForm, position: e.target.value || null })}
              placeholder="Kosongkan = semua jabatan"
            />
          </div>
          <p className="text-[11px] text-slate-500">
            Isi minimal satu syarat. Semakin banyak syarat yang cocok, semakin diprioritaskan.
          </p>
          {ruleError && <p className="error-text">{ruleError}</p>}
          <div className="flex gap-2">
            <button type="submit" className="btn-primary btn-sm flex-1" disabled={ruleSaving}>
              {ruleSaving ? <InlineSpinner /> : ruleForm.id ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {ruleForm.id ? 'Simpan Perubahan' : 'Tambah Aturan'}
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={closeRuleForm} disabled={ruleSaving}>
              Batal
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={deletingRule !== null}
        onClose={() => {
          if (!ruleDeleting) setDeletingRule(null);
        }}
        title="Hapus Aturan Shift"
        description={deletingRule ? `${list.find((s) => s.id === deletingRule.shift_id)?.name ?? 'Shift'} • ${ruleSummary(deletingRule)}` : undefined}
        size="sm"
        busy={ruleDeleting}
      >
        <p className="text-sm text-slate-600">
          Karyawan yang cocok akan kembali mengikuti aturan lain atau shift default.
        </p>
        {ruleError && <p className="error-text mt-2">{ruleError}</p>}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            className="btn-danger btn-sm flex-1"
            onClick={() => void handleDeleteRule()}
            disabled={ruleDeleting}
          >
            {ruleDeleting ? <InlineSpinner /> : <Trash2 className="h-4 w-4" />}
            {ruleDeleting ? 'Menghapus...' : 'Hapus Aturan'}
          </button>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setDeletingRule(null)}
            disabled={ruleDeleting}
          >
            Batal
          </button>
        </div>
      </Modal>

      <div className="card space-y-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Jam Operasional Cabang</h2>
          <p className="mt-1 text-xs text-slate-500">
            Atur jam buka dan tutup per hari untuk setiap cabang.
          </p>
        </div>
        {hoursSuccess && (
          <p className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
            <Check className="mt-0.5 h-4 w-4 shrink-0" /> {hoursSuccess}
          </p>
        )}
        <button type="button" className="btn-secondary btn-sm w-full" onClick={openHours}>
          <Clock3 className="h-4 w-4" /> Atur Jam Operasional
        </button>
      </div>

      <Modal
        open={hoursOpen}
        onClose={closeHours}
        title="Jam Operasional Cabang"
        description='Centang "Sama dengan" agar hari lain mengikuti jam yang sama.'
        busy={hoursSaving}
      >
        <form onSubmit={handleSaveHours} className="space-y-4" noValidate>

        <div>
          <label className="label" htmlFor="hours-office">Lokasi / cabang</label>
          <select
            id="hours-office"
            className="input"
            value={selectedOffice}
            onChange={(e) => handleSelectOffice(e.target.value)}
            disabled={offices.length === 0}
          >
            {offices.length === 0 && <option value="">Belum ada lokasi</option>}
            {offices.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} ({o.category === 'pusat' ? 'Pusat' : 'Cabang'})
              </option>
            ))}
          </select>
        </div>

        {hoursLoading ? (
          <div className="skeleton h-40 w-full" />
        ) : (
          <div className="space-y-3">
            {effectiveHours.map((row, index) => {
              const followedSource = follow[index];
              const isFollowed = followedSource !== null;
              return (
                <div key={row.day_of_week} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">{DAYS[index]}</p>
                    <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                      <input
                        type="checkbox"
                        className="h-5 w-5 accent-brand-700"
                        checked={row.is_closed}
                        disabled={isFollowed}
                        onChange={(e) => updateDay(index, { is_closed: e.target.checked })}
                      />
                      Libur
                    </label>
                  </div>

                  {row.is_closed ? (
                    <p className="text-sm text-slate-500">Cabang tutup sepanjang hari.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="label" htmlFor={`hours-open-${index}`}>Jam buka</label>
                        <input
                          id={`hours-open-${index}`}
                          type="time"
                          className="input"
                          value={row.open_time}
                          disabled={isFollowed}
                          onChange={(e) => updateDay(index, { open_time: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="label" htmlFor={`hours-close-${index}`}>Jam tutup</label>
                        <input
                          id={`hours-close-${index}`}
                          type="time"
                          className="input"
                          value={row.close_time}
                          disabled={isFollowed}
                          onChange={(e) => updateDay(index, { close_time: e.target.value })}
                        />
                      </div>
                    </div>
                  )}

                  {index > 0 && (
                    <div className="space-y-2 border-t border-slate-200 pt-2">
                      <label className="check-row">
                        <input
                          type="checkbox"
                          checked={isFollowed}
                          onChange={(e) => toggleFollow(index, e.target.checked)}
                        />
                        Sama dengan hari lain
                      </label>
                      {isFollowed && (
                        <div>
                          <label className="label" htmlFor={`hours-follow-${index}`}>Ikuti jam hari</label>
                          <select
                            id={`hours-follow-${index}`}
                            className="input"
                            value={followedSource ?? index - 1}
                            onChange={(e) => setFollowSource(index, Number(e.target.value))}
                          >
                            {DAYS.slice(0, index).map((day, dayIndex) => (
                              <option key={day} value={dayIndex}>{day}</option>
                            ))}
                          </select>
                          <p className="mt-1 flex items-center gap-1 text-xs text-emerald-700">
                            <Check className="h-3.5 w-3.5" /> Jam {DAYS[index]} sama dengan {DAYS[followedSource ?? index - 1]}.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

          {hoursError && <p className="error-text">{hoursError}</p>}

          <div className="flex gap-2">
            <button type="submit" className="btn-primary btn-sm flex-1" disabled={hoursSaving || hoursLoading || !selectedOffice}>
              {hoursSaving ? <InlineSpinner /> : <Save className="h-4 w-4" />}
              {hoursSaving ? 'Menyimpan...' : 'Simpan Jam Operasional'}
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={closeHours} disabled={hoursSaving}>
              Batal
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
