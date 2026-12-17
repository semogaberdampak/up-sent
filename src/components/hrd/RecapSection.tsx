import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Download, FileSpreadsheet, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { AttendanceStatus, Profile, Shift, ShiftRule } from '@/types';
import {
  deleteRecapAttendance,
  fetchRecap,
  listDepartments,
  listEmployees,
  listShiftRules,
  listShifts,
  PAGE_SIZE,
  saveRecapAttendance,
  type RecapRow
} from '@/lib/api';
import { resolveShiftForProfile } from '@/lib/shift';
import { downloadFile, toCsv } from '@/lib/csv';
import { formatDistance } from '@/lib/haversine';
import {
  calcEarlyLeaveMinutes,
  calcLateMinutes,
  formatTime,
  STATUS_CLASS,
  STATUS_LABEL,
  todayIso
} from '@/lib/attendance';
import { CardSkeleton, InlineSpinner } from '@/components/ui/Spinner';
import { Modal } from '@/components/ui/Modal';

type StatusMode = 'auto' | 'alpha' | 'dinas_luar';

interface RecapForm {
  id?: string;
  employee_id: string;
  attendance_date: string;
  check_in_time: string;
  check_out_time: string;
  statusMode: StatusMode;
  note: string;
}

function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function localIso(date: string, time: string): string {
  return new Date(`${date}T${time}:00`).toISOString();
}

function isoToHHMM(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function emptyForm(employeeId = ''): RecapForm {
  return {
    employee_id: employeeId,
    attendance_date: todayIso(),
    check_in_time: '08:00',
    check_out_time: '17:00',
    statusMode: 'auto',
    note: ''
  };
}

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
}

export function RecapSection() {
  const [month, setMonth] = useState(currentMonth());
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [departmentId, setDepartmentId] = useState('');
  const [rows, setRows] = useState<RecapRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [employees, setEmployees] = useState<Profile[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [shiftRules, setShiftRules] = useState<ShiftRule[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<RecapForm>(() => emptyForm());
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingRow, setDeletingRow] = useState<RecapRow | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    listDepartments().then(setDepartments).catch(() => undefined);
    Promise.all([listEmployees(), listShifts(), listShiftRules()])
      .then(([emps, shiftList, rules]) => {
        setEmployees(emps);
        setShifts(shiftList);
        setShiftRules(rules);
      })
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchRecap(month, departmentId || undefined, 0, PAGE_SIZE);
      setRows(data);
      setPage(0);
      setHasMore(data.length === PAGE_SIZE);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat rekap.');
    } finally {
      setLoading(false);
    }
  }, [month, departmentId]);

  const loadMore = useCallback(async () => {
    setLoadingMore(true);
    setError('');
    try {
      const nextPage = page + 1;
      const data = await fetchRecap(month, departmentId || undefined, nextPage, PAGE_SIZE);
      setRows((prev) => [...prev, ...data]);
      setPage(nextPage);
      setHasMore(data.length === PAGE_SIZE);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat rekap.');
    } finally {
      setLoadingMore(false);
    }
  }, [month, departmentId, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = useMemo(() => {
    return {
      total: rows.length,
      terlambat: rows.filter((r) => r.status === 'terlambat').length,
      pulangCepat: rows.filter((r) => r.status === 'pulang_cepat').length,
      dinasLuar: rows.filter((r) => r.status === 'dinas_luar').length,
      mock: rows.filter((r) => r.is_mock_location).length
    };
  }, [rows]);

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === form.employee_id) ?? null,
    [employees, form.employee_id]
  );

  const selectedShift = useMemo(
    () => (selectedEmployee ? resolveShiftForProfile(selectedEmployee, shifts, shiftRules) : null),
    [selectedEmployee, shifts, shiftRules]
  );

  const openCreate = () => {
    setForm(emptyForm(employees[0]?.id ?? ''));
    setFormError('');
    setSuccess('');
    setFormOpen(true);
  };

  const openEdit = (row: RecapRow) => {
    setForm({
      id: row.id,
      employee_id: row.employee_id,
      attendance_date: row.attendance_date,
      check_in_time: isoToHHMM(row.check_in_at),
      check_out_time: isoToHHMM(row.check_out_at),
      statusMode: row.status === 'alpha' ? 'alpha' : row.status === 'dinas_luar' ? 'dinas_luar' : 'auto',
      note: row.note ?? ''
    });
    setFormError('');
    setSuccess('');
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setFormError('');
  };

  /** Hitung status dan menit terlambat/pulang cepat dari jam dan shift karyawan. */
  const computeStatus = (f: RecapForm): {
    status: AttendanceStatus;
    late: number;
    early: number;
    checkInIso: string | null;
    checkOutIso: string | null;
  } => {
    const checkInIso = f.check_in_time ? localIso(f.attendance_date, f.check_in_time) : null;
    const checkOutIso = f.check_out_time ? localIso(f.attendance_date, f.check_out_time) : null;
    if (f.statusMode === 'alpha') {
      return { status: 'alpha', late: 0, early: 0, checkInIso: null, checkOutIso: null };
    }
    if (f.statusMode === 'dinas_luar') {
      return { status: 'dinas_luar', late: 0, early: 0, checkInIso, checkOutIso };
    }
    const late =
      checkInIso && selectedShift ? calcLateMinutes(new Date(checkInIso), selectedShift) : 0;
    const early =
      checkOutIso && selectedShift ? calcEarlyLeaveMinutes(new Date(checkOutIso), selectedShift) : 0;
    const status: AttendanceStatus =
      early > 0 ? 'pulang_cepat' : late > 0 ? 'terlambat' : 'hadir_tepat_waktu';
    return { status, late, early, checkInIso, checkOutIso };
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSuccess('');
    if (!form.employee_id) return setFormError('Pilih karyawan.');
    if (!form.attendance_date) return setFormError('Tanggal presensi wajib diisi.');
    if (form.statusMode !== 'alpha' && !form.check_in_time) {
      return setFormError('Isi jam masuk, atau pilih status Alpha.');
    }
    if (form.check_in_time && form.check_out_time && form.check_out_time < form.check_in_time) {
      return setFormError('Jam pulang tidak boleh sebelum jam masuk.');
    }
    const computed = computeStatus(form);
    setSaving(true);
    try {
      await saveRecapAttendance({
        id: form.id,
        employee_id: form.employee_id,
        attendance_date: form.attendance_date,
        check_in_at: computed.checkInIso,
        check_out_at: computed.checkOutIso,
        status: computed.status,
        late_minutes: computed.late,
        early_leave_minutes: computed.early,
        note: form.note.trim() || null
      });
      setSuccess(form.id ? 'Data rekap presensi diperbarui.' : 'Data rekap presensi ditambahkan.');
      setFormOpen(false);
      const savedMonth = form.attendance_date.slice(0, 7);
      if (savedMonth !== month) setMonth(savedMonth);
      else await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan data presensi.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingRow) return;
    setDeleteError('');
    setSuccess('');
    setDeleteBusy(true);
    try {
      await deleteRecapAttendance(deletingRow.id);
      setDeletingRow(null);
      setSuccess('Data rekap presensi dihapus.');
      await load();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Gagal menghapus data presensi.');
    } finally {
      setDeleteBusy(false);
    }
  };

  // Ekspor selalu mengambil seluruh data bulan terpilih, bukan hanya baris yang sudah dimuat.
  const loadAllRows = async (): Promise<RecapRow[] | null> => {
    setError('');
    try {
      return await fetchRecap(month, departmentId || undefined, 0, 10000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat seluruh rekap untuk ekspor.');
      return null;
    }
  };

  const exportCsv = async () => {
    const allRows = await loadAllRows();
    if (!allRows) return;
    const header = [
      'Tanggal',
      'Nama',
      'Divisi',
      'Jam Masuk',
      'Jam Pulang',
      'Status',
      'Terlambat (menit)',
      'Pulang Cepat (menit)',
      'Jarak Masuk (m)',
      'Lokasi Palsu'
    ];
    const body = allRows.map((r) => [
      r.attendance_date,
      r.employee_name,
      r.department_name,
      formatTime(r.check_in_at),
      formatTime(r.check_out_at),
      STATUS_LABEL[r.status],
      r.late_minutes,
      r.early_leave_minutes,
      r.check_in_distance_m != null ? Math.round(r.check_in_distance_m) : '',
      r.is_mock_location ? 'Ya' : 'Tidak'
    ]);
    downloadFile(`rekap-presensi-${month}.csv`, toCsv([header, ...body]), 'text/csv;charset=utf-8');
  };

  const exportExcel = async () => {
    const allRows = await loadAllRows();
    if (!allRows) return;
    const header = [
      'Tanggal',
      'Nama',
      'Divisi',
      'Jam Masuk',
      'Jam Pulang',
      'Status',
      'Terlambat (menit)',
      'Pulang Cepat (menit)',
      'Jarak Masuk (m)',
      'Lokasi Palsu'
    ];
    const body = allRows.map((r) => [
      r.attendance_date,
      r.employee_name,
      r.department_name,
      formatTime(r.check_in_at),
      formatTime(r.check_out_at),
      STATUS_LABEL[r.status],
      r.late_minutes,
      r.early_leave_minutes,
      r.check_in_distance_m != null ? Math.round(r.check_in_distance_m) : '',
      r.is_mock_location ? 'Ya' : 'Tidak'
    ]);
    const table = `<table border="1"><thead><tr>${header
      .map((h) => `<th>${escapeHtml(h)}</th>`)
      .join('')}</tr></thead><tbody>${body
      .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
      .join('')}</tbody></table>`;
    downloadFile(`rekap-presensi-${month}.xls`, table, 'application/vnd.ms-excel;charset=utf-8');
  };

  return (
    <div className="space-y-4">
      {success && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}
      {error && !formOpen && !deletingRow && (
        <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>
      )}

      <div className="card space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="rekap-month">
              Bulan
            </label>
            <input id="rekap-month" type="month" className="input" value={month} onChange={(e) => setMonth(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="rekap-dept">
              Divisi
            </label>
            <select id="rekap-dept" className="input" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
              <option value="">Semua Divisi</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button type="button" className="btn-primary btn-sm w-full" onClick={openCreate}>
          <Plus className="h-4 w-4" /> Tambah Data Presensi
        </button>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary btn-sm flex-1" onClick={() => void load()} disabled={loading}>
            {loading ? <InlineSpinner /> : <RefreshCw className="h-4 w-4" />} Muat
          </button>
          <button type="button" className="btn-primary btn-sm flex-1" onClick={() => void exportCsv()} disabled={rows.length === 0}>
            <Download className="h-4 w-4" /> CSV
          </button>
          <button type="button" className="btn-primary btn-sm flex-1" onClick={() => void exportExcel()} disabled={rows.length === 0}>
            <FileSpreadsheet className="h-4 w-4" /> Excel
          </button>
        </div>
      </div>

      <ModelForm
        open={formOpen}
        onClose={closeForm}
        form={form}
        setForm={setForm}
        employees={employees}
        selectedShift={selectedShift}
        computed={formOpen ? computeStatus(form) : null}
        error={formError}
        saving={saving}
        onSubmit={handleSave}
      />

      <Modal
        open={deletingRow !== null}
        onClose={() => {
          if (!deleteBusy) setDeletingRow(null);
        }}
        title="Hapus Data Rekap"
        description={deletingRow ? `${deletingRow.employee_name} • ${deletingRow.attendance_date}` : undefined}
        size="sm"
        busy={deleteBusy}
      >
        <p className="text-sm text-slate-600">Data presensi ini akan dihapus permanen. Lanjutkan?</p>
        {deleteError && <p className="error-text mt-2">{deleteError}</p>}
        <div className="mt-4 flex gap-2">
          <button type="button" className="btn-danger btn-sm flex-1" onClick={() => void handleDelete()} disabled={deleteBusy}>
            {deleteBusy ? <InlineSpinner /> : <Trash2 className="h-4 w-4" />}
            {deleteBusy ? 'Menghapus...' : 'Hapus Data'}
          </button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setDeletingRow(null)} disabled={deleteBusy}>
            Batal
          </button>
        </div>
      </Modal>

      <div className="grid grid-cols-4 gap-2">
        <div className="card p-2.5 text-center">
          <p className="text-xl font-bold leading-none text-slate-900">{summary.total}</p>
          <p className="mt-1 text-[10px] text-slate-500">Data</p>
        </div>
        <div className="card p-2.5 text-center">
          <p className="text-xl font-bold leading-none text-amber-600">{summary.terlambat}</p>
          <p className="mt-1 text-[10px] text-slate-500">Terlambat</p>
        </div>
        <div className="card p-2.5 text-center">
          <p className="text-xl font-bold leading-none text-orange-600">{summary.pulangCepat}</p>
          <p className="mt-1 text-[10px] text-slate-500">P. Cepat</p>
        </div>
        <div className="card p-2.5 text-center">
          <p className="text-xl font-bold leading-none text-red-600">{summary.mock}</p>
          <p className="mt-1 text-[10px] text-slate-500">Mock GPS</p>
        </div>
      </div>

      {loading ? (
        <CardSkeleton />
      ) : rows.length === 0 ? (
        <div className="card py-8 text-center text-sm text-slate-500">Tidak ada data presensi pada bulan ini.</div>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <div key={r.id} className="card p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{r.employee_name}</p>
                  <p className="text-xs text-slate-500">
                    {r.department_name} •{' '}
                    {new Date(`${r.attendance_date}T00:00:00`).toLocaleDateString('id-ID', {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short'
                    })}
                  </p>
                </div>
                <div className="flex shrink-0 items-start gap-1">
                  <span className={`badge shrink-0 ${STATUS_CLASS[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                <span>Masuk {formatTime(r.check_in_at)}</span>
                <span>Pulang {formatTime(r.check_out_at)}</span>
                {r.late_minutes > 0 && <span className="text-amber-700">+{r.late_minutes} mnt</span>}
                {r.early_leave_minutes > 0 && <span className="text-orange-700">-{r.early_leave_minutes} mnt</span>}
                {r.check_in_distance_m != null && <span>{formatDistance(r.check_in_distance_m)}</span>}
                {r.is_mock_location && <span className="font-semibold text-red-700">Lokasi palsu</span>}
                {r.note && <span className="w-full text-slate-500">Catatan: {r.note}</span>}
              </div>
              <div className="mt-2 flex justify-end gap-1.5 border-t border-slate-100 pt-2">
                <button
                  type="button"
                  className="flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 transition-all duration-150 active:scale-95"
                  onClick={() => openEdit(r)}
                  aria-label="Edit data rekap"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  type="button"
                  className="flex h-9 items-center gap-1 rounded-lg border border-red-200 px-2.5 text-xs font-medium text-red-600 transition-all duration-150 active:scale-95"
                  onClick={() => {
                    setDeleteError('');
                    setDeletingRow(r);
                  }}
                  aria-label="Hapus data rekap"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Hapus
                </button>
              </div>
            </div>
          ))}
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

interface ModelFormProps {
  open: boolean;
  onClose: () => void;
  form: RecapForm;
  setForm: (next: RecapForm) => void;
  employees: Profile[];
  selectedShift: Shift | null;
  computed: { status: AttendanceStatus; late: number; early: number } | null;
  error: string;
  saving: boolean;
  onSubmit: (e: FormEvent) => void;
}

function ModelForm({
  open,
  onClose,
  form,
  setForm,
  employees,
  selectedShift,
  computed,
  error,
  saving,
  onSubmit
}: ModelFormProps) {
  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      title={form.id ? 'Edit Data Rekap' : 'Tambah Data Rekap'}
      description="Isi jam masuk/pulang; status dan menit keterlambatan dihitung dari shift karyawan."
      busy={saving}
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div>
          <label className="label" htmlFor="recap-emp">Karyawan</label>
          <select
            id="recap-emp"
            className="input"
            value={form.employee_id}
            onChange={(e) => setForm({ ...form, employee_id: e.target.value })}
          >
            <option value="">- Pilih karyawan -</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.full_name}
                {emp.department?.name ? ` • ${emp.department.name}` : ''}
              </option>
            ))}
          </select>
          {selectedShift && (
            <p className="mt-1 text-[11px] text-slate-500">
              Shift otomatis: {selectedShift.name} ({selectedShift.start_time.slice(0, 5)}–{selectedShift.end_time.slice(0, 5)}, toleransi{' '}
              {selectedShift.late_tolerance_minutes} menit)
            </p>
          )}
        </div>

        <div>
          <label className="label" htmlFor="recap-date">Tanggal</label>
          <input
            id="recap-date"
            type="date"
            className="input"
            value={form.attendance_date}
            onChange={(e) => setForm({ ...form, attendance_date: e.target.value })}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="recap-in">Jam masuk</label>
            <input
              id="recap-in"
              type="time"
              className="input"
              value={form.check_in_time}
              disabled={form.statusMode === 'alpha'}
              onChange={(e) => setForm({ ...form, check_in_time: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="recap-out">Jam pulang</label>
            <input
              id="recap-out"
              type="time"
              className="input"
              value={form.check_out_time}
              disabled={form.statusMode === 'alpha'}
              onChange={(e) => setForm({ ...form, check_out_time: e.target.value })}
            />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="recap-status">Status</label>
          <select
            id="recap-status"
            className="input"
            value={form.statusMode}
            onChange={(e) => setForm({ ...form, statusMode: e.target.value as StatusMode })}
          >
            <option value="auto">Otomatis (dari jam &amp; shift)</option>
            <option value="dinas_luar">Dinas Luar</option>
            <option value="alpha">Alpha (tanpa kehadiran)</option>
          </select>
          {computed && (
            <p className="mt-1 text-[11px] text-slate-500">
              Hasil: {STATUS_LABEL[computed.status]}
              {computed.late > 0 ? ` • terlambat ${computed.late} menit` : ''}
              {computed.early > 0 ? ` • pulang cepat ${computed.early} menit` : ''}
            </p>
          )}
        </div>

        <div>
          <label className="label" htmlFor="recap-note">Catatan (opsional)</label>
          <input
            id="recap-note"
            className="input"
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
            placeholder="Contoh: koreksi oleh HRD"
          />
        </div>

        {error && <p className="error-text">{error}</p>}

        <div className="flex gap-2">
          <button type="submit" className="btn-primary btn-sm flex-1" disabled={saving}>
            {saving ? <InlineSpinner /> : form.id ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {saving ? 'Menyimpan...' : form.id ? 'Simpan Perubahan' : 'Tambah Data'}
          </button>
          <button type="button" className="btn-secondary btn-sm" onClick={onClose} disabled={saving}>
            Batal
          </button>
        </div>
      </form>
    </Modal>
  );
}
