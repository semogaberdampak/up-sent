import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, UserRound, X } from 'lucide-react';
import type { Profile, Role } from '@/types';
import { listDepartments, listEmployees, updateEmployee, type EmployeeUpdate } from '@/lib/api';
import { InlineSpinner } from '@/components/ui/Spinner';

const ROLE_LABEL: Record<Role, string> = { employee: 'Karyawan', kabag: 'KABAG', hrd: 'HRD / Admin' };

export function EmployeeSection() {
  const [employees, setEmployees] = useState<Profile[]>([]);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<EmployeeUpdate>({
    role: 'employee',
    department_id: null,
    position: '',
    leave_quota: 12,
    is_active: true
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [emps, depts] = await Promise.all([listEmployees(), listDepartments()]);
      setEmployees(emps);
      setDepartments(depts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data karyawan.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const startEdit = (p: Profile) => {
    setEditingId(p.id);
    setForm({
      role: p.role,
      department_id: p.department_id ?? null,
      position: p.position ?? '',
      leave_quota: p.leave_quota,
      is_active: p.is_active !== false
    });
    setError('');
    setSuccess('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingId) return;
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      await updateEmployee(editingId, { ...form, position: form.position.trim() });
      setSuccess('Data karyawan berhasil diperbarui.');
      setEditingId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui data karyawan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Master data karyawan. Untuk mendaftarkan akun baru, buat user di Supabase Auth (email + password).
        Profil dibuat otomatis oleh trigger.
      </div>

      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {success && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}

      {loading ? (
        <div className="skeleton h-24 w-full" />
      ) : (
        <div className="space-y-2">
          {employees.map((p) => {
            const isEditing = editingId === p.id;
            return (
              <div key={p.id} className="card p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-800">
                      {p.full_name.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{p.full_name}</p>
                      <p className="truncate text-xs text-slate-500">
                        {ROLE_LABEL[p.role]} • {p.department?.name || '-'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {p.position || '-'} • sisa cuti {p.leave_quota} hari •{' '}
                        <span className={p.is_active === false ? 'text-red-600' : 'text-emerald-700'}>
                          {p.is_active === false ? 'Nonaktif' : 'Aktif'}
                        </span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => (isEditing ? setEditingId(null) : startEdit(p))}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-all duration-150 active:scale-95"
                    aria-label="Edit karyawan"
                  >
                    {isEditing ? <X className="h-4 w-4" /> : <Pencil className="h-4 w-4" />}
                  </button>
                </div>

                {isEditing && (
                  <form onSubmit={handleSubmit} className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="label" htmlFor={`emp-role-${p.id}`}>Peran</label>
                        <select
                          id={`emp-role-${p.id}`}
                          className="input"
                          value={form.role}
                          onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
                        >
                          <option value="employee">Karyawan</option>
                          <option value="kabag">KABAG</option>
                          <option value="hrd">HRD / Admin</option>
                        </select>
                      </div>
                      <div>
                        <label className="label" htmlFor={`emp-dept-${p.id}`}>Divisi</label>
                        <select
                          id={`emp-dept-${p.id}`}
                          className="input"
                          value={form.department_id ?? ''}
                          onChange={(e) => setForm({ ...form, department_id: e.target.value || null })}
                        >
                          <option value="">-</option>
                          {departments.map((d) => (
                            <option key={d.id} value={d.id}>{d.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="label" htmlFor={`emp-pos-${p.id}`}>Jabatan</label>
                      <input
                        id={`emp-pos-${p.id}`}
                        className="input"
                        value={form.position}
                        onChange={(e) => setForm({ ...form, position: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="label" htmlFor={`emp-quota-${p.id}`}>Sisa kuota cuti tahunan (hari)</label>
                      <input
                        id={`emp-quota-${p.id}`}
                        type="number"
                        min={0}
                        step={0.5}
                        className="input"
                        value={form.leave_quota}
                        onChange={(e) => setForm({ ...form, leave_quota: Number(e.target.value) })}
                      />
                    </div>
                    <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-brand-700"
                        checked={form.is_active}
                        onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                      />
                      Akun aktif
                    </label>
                    <button type="submit" className="btn-primary btn-sm w-full" disabled={saving}>
                      {saving ? <InlineSpinner /> : <UserRound className="h-4 w-4" />}
                      {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
