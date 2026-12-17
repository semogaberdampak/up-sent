import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, UserRound, X } from 'lucide-react';
import type { OfficeLocation, Profile, Role } from '@/types';
import {
  DEMO_MODE,
  PAGE_SIZE,
  createEmployee,
  listDepartments,
  listEmployeesPage,
  listOfficeLocations,
  updateEmployee,
  type EmployeeCreate
} from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { InlineSpinner } from '@/components/ui/Spinner';
import { Modal } from '@/components/ui/Modal';

const ROLE_LABEL: Record<Role, string> = { employee: 'Karyawan', kabag: 'KABAG', hrd: 'HRD / Admin' };
const PLACEMENT_LABEL = { pusat: 'Pusat', cabang: 'Cabang' } as const;

const EMPTY_FORM: EmployeeCreate = {
  full_name: '',
  email: '',
  password: '',
  role: 'employee',
  department_id: null,
  section: '',
  placement_type: 'pusat',
  office_location_id: null,
  position: '',
  leave_quota: 12,
  is_active: true
};

export function EmployeeSection() {
  const { refresh: refreshAuth } = useAuth();
  const [employees, setEmployees] = useState<Profile[]>([]);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [offices, setOffices] = useState<OfficeLocation[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<EmployeeCreate>(EMPTY_FORM);
  const [filterPlacement, setFilterPlacement] = useState<'' | 'pusat' | 'cabang'>('');
  const [filterOffice, setFilterOffice] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [emps, depts, locs] = await Promise.all([
        listEmployeesPage(0, PAGE_SIZE),
        listDepartments(),
        listOfficeLocations()
      ]);
      setEmployees(emps);
      setPage(0);
      setHasMore(emps.length === PAGE_SIZE);
      setDepartments(depts);
      setOffices(locs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data karyawan.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    setLoadingMore(true);
    setError('');
    try {
      const nextPage = page + 1;
      const emps = await listEmployeesPage(nextPage, PAGE_SIZE);
      setEmployees((prev) => [...prev, ...emps]);
      setPage(nextPage);
      setHasMore(emps.length === PAGE_SIZE);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data karyawan.');
    } finally {
      setLoadingMore(false);
    }
  }, [page]);

  useEffect(() => {
    void load();
  }, [load]);

  const firstOfficeFor = (placement: 'pusat' | 'cabang', list: OfficeLocation[] = offices): string | null =>
    list.find((o) => o.is_active && o.category === placement)?.id ??
    list.find((o) => o.category === placement)?.id ??
    null;

  const startCreate = () => {
    const placement = 'pusat' as const;
    setCreating(true);
    setEditingId(null);
    setForm({ ...EMPTY_FORM, placement_type: placement, office_location_id: firstOfficeFor(placement) });
    setError('');
    setSuccess('');
  };

  const startEdit = (p: Profile) => {
    const placement = p.placement_type ?? 'pusat';
    setEditingId(p.id);
    setCreating(false);
    setForm({
      full_name: p.full_name,
      email: p.email ?? '',
      password: '',
      role: p.role,
      department_id: p.department_id ?? null,
      section: p.section ?? '',
      placement_type: placement,
      office_location_id: p.office_location_id ?? firstOfficeFor(placement),
      position: p.position ?? '',
      leave_quota: p.leave_quota,
      is_active: p.is_active !== false
    });
    setError('');
    setSuccess('');
  };

  const cancelForm = () => {
    setEditingId(null);
    setCreating(false);
    setError('');
  };

  const handlePlacementChange = (placement: 'pusat' | 'cabang') => {
    setForm((f) => ({
      ...f,
      placement_type: placement,
      office_location_id: firstOfficeFor(placement)
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!form.placement_type) return setError('Pilih penempatan Pusat atau Cabang.');
    if (!form.office_location_id) {
      return setError(
        form.placement_type === 'cabang'
          ? 'Pilih cabang. Jika belum ada, tambah cabang di menu Lokasi.'
          : 'Pilih lokasi kantor pusat. Jika belum ada, tambah di menu Lokasi.'
      );
    }
    setSaving(true);
    try {
      const payload: EmployeeCreate = {
        ...form,
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        position: form.position.trim()
      };
      if (creating) {
        await createEmployee(payload);
        setSuccess('Karyawan berhasil ditambahkan.');
      } else if (editingId) {
        await updateEmployee(editingId, {
          role: payload.role,
          department_id: payload.department_id,
          section: payload.section?.trim() || null,
          placement_type: payload.placement_type,
          office_location_id: payload.office_location_id,
          position: payload.position,
          leave_quota: payload.leave_quota,
          is_active: payload.is_active
        });
        setSuccess('Data karyawan berhasil diperbarui.');
      }
      setEditingId(null);
      setCreating(false);
      await Promise.all([load(), refreshAuth()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan data karyawan.');
    } finally {
      setSaving(false);
    }
  };

  const formOffices = useMemo(
    () => offices.filter((o) => o.category === form.placement_type),
    [offices, form.placement_type]
  );

  const filterOffices = useMemo(
    () => offices.filter((o) => !filterPlacement || o.category === filterPlacement),
    [offices, filterPlacement]
  );

  const filteredEmployees = useMemo(
    () =>
      employees.filter((p) => {
        const placement = p.placement_type ?? 'pusat';
        if (filterPlacement && placement !== filterPlacement) return false;
        if (filterOffice && p.office_location_id !== filterOffice) return false;
        return true;
      }),
    [employees, filterPlacement, filterOffice]
  );

  const branchCount = offices.filter((o) => o.category === 'cabang').length;
  const showForm = creating || editingId !== null;

  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <p>Atur penempatan karyawan di Pusat atau Cabang. Tambah cabang baru di menu <strong>Lokasi</strong>.</p>
        <p className="mt-1">
          {DEMO_MODE
            ? 'Mode demo: karyawan baru langsung bisa dipakai login.'
            : 'Akun login baru dibuat lewat Supabase Edge Function create-employee.'}
        </p>
      </div>

      {error && !showForm && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {success && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}

      <button type="button" className="btn-primary btn-sm w-full" onClick={startCreate}>
        <Plus className="h-4 w-4" /> Tambah Karyawan
      </button>

      <Modal
        open={showForm}
        onClose={cancelForm}
        title={creating ? 'Tambah Karyawan' : 'Edit Karyawan'}
        description={creating ? 'Buat akun karyawan baru.' : 'Ubah data karyawan.'}
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

          {creating && (
            <>
              <div>
                <label className="label" htmlFor="emp-new-name">Nama lengkap</label>
                <input
                  id="emp-new-name"
                  className="input"
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="emp-new-email">Email login</label>
                <input
                  id="emp-new-email"
                  type="email"
                  className="input"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              </div>
              {!DEMO_MODE && (
                <div>
                  <label className="label" htmlFor="emp-new-pass">Password login</label>
                  <input
                    id="emp-new-pass"
                    type="password"
                    className="input"
                    minLength={6}
                    value={form.password ?? ''}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    required
                  />
                  <p className="mt-1 text-[11px] text-slate-500">Minimal 6 karakter. Sampaikan ke karyawan.</p>
                </div>
              )}
            </>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="emp-role">Peran</label>
              <select
                id="emp-role"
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
              <label className="label" htmlFor="emp-dept">Divisi</label>
              <select
                id="emp-dept"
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
            <label className="label" htmlFor="emp-section">Bagian</label>
            <input
              id="emp-section"
              className="input"
              value={form.section ?? ''}
              onChange={(e) => setForm({ ...form, section: e.target.value })}
              placeholder="Contoh: Akuntansi, Tata Usaha"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Dipakai untuk alokasi shift otomatis bersama divisi dan jabatan.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="emp-placement">Penempatan</label>
              <select
                id="emp-placement"
                className="input"
                value={form.placement_type}
                onChange={(e) => handlePlacementChange(e.target.value as 'pusat' | 'cabang')}
              >
                <option value="pusat">Pusat</option>
                <option value="cabang">Cabang</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="emp-office">
                {form.placement_type === 'cabang' ? 'Cabang' : 'Kantor Pusat'}
              </label>
              <select
                id="emp-office"
                className="input"
                value={form.office_location_id ?? ''}
                onChange={(e) => setForm({ ...form, office_location_id: e.target.value || null })}
              >
                <option value="">-</option>
                {formOffices.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}{o.is_active ? '' : ' (nonaktif)'}
                  </option>
                ))}
              </select>
              {formOffices.length === 0 && (
                <p className="mt-1 text-[11px] text-amber-700">
                  Belum ada {form.placement_type === 'cabang' ? `cabang (total cabang: ${branchCount})` : 'kantor pusat'}.
                  Tambah di menu Lokasi.
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="emp-pos">Jabatan</label>
              <input
                id="emp-pos"
                className="input"
                value={form.position}
                onChange={(e) => setForm({ ...form, position: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor="emp-quota">Sisa kuota cuti (hari)</label>
              <input
                id="emp-quota"
                type="number"
                min={0}
                step={0.5}
                className="input"
                value={form.leave_quota}
                onChange={(e) => setForm({ ...form, leave_quota: Number(e.target.value) })}
              />
            </div>
          </div>

          <label className="check-row">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            />
            Akun aktif
          </label>

          <button type="submit" className="btn-primary btn-sm w-full" disabled={saving}>
            {saving ? <InlineSpinner /> : <UserRound className="h-4 w-4" />}
            {saving ? 'Menyimpan...' : creating ? 'Simpan Karyawan' : 'Simpan Perubahan'}
          </button>
        </form>
      </Modal>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label" htmlFor="filter-placement">Filter penempatan</label>
          <select
            id="filter-placement"
            className="input"
            value={filterPlacement}
            onChange={(e) => {
              setFilterPlacement(e.target.value as '' | 'pusat' | 'cabang');
              setFilterOffice('');
            }}
          >
            <option value="">Semua</option>
            <option value="pusat">Pusat</option>
            <option value="cabang">Cabang</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="filter-office">Filter lokasi / cabang</label>
          <select
            id="filter-office"
            className="input"
            value={filterOffice}
            onChange={(e) => setFilterOffice(e.target.value)}
          >
            <option value="">Semua</option>
            {filterOffices.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="skeleton h-24 w-full" />
      ) : filteredEmployees.length === 0 ? (
        <p className="card text-center text-sm text-slate-500">Tidak ada karyawan untuk filter ini.</p>
      ) : (
        <div className="space-y-2">
          {filteredEmployees.map((p) => {
            const isEditing = editingId === p.id;
            const placement = p.placement_type ?? 'pusat';
            const officeName = p.office_location?.name || (placement === 'pusat' ? 'Kantor Pusat' : 'Cabang belum dipilih');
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
                        {ROLE_LABEL[p.role]} • {PLACEMENT_LABEL[placement]} • {officeName}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        Divisi {p.department?.name || '-'}
                        {p.section ? ` / ${p.section}` : ''} • {p.position || '-'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        sisa cuti {p.leave_quota} hari •{' '}
                        <span className={p.is_active === false ? 'text-red-600' : 'text-emerald-700'}>
                          {p.is_active === false ? 'Nonaktif' : 'Aktif'}
                        </span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => (isEditing ? cancelForm() : startEdit(p))}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-all duration-150 active:scale-95"
                    aria-label="Edit karyawan"
                  >
                    {isEditing ? <X className="h-4 w-4" /> : <Pencil className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            );
          })}
          {hasMore && (
            <button
              type="button"
              className="btn-secondary btn-sm w-full"
              disabled={loadingMore}
              onClick={() => void loadMore()}
            >
              {loadingMore ? <InlineSpinner /> : null}
              {loadingMore ? 'Memuat...' : 'Muat lebih banyak'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
