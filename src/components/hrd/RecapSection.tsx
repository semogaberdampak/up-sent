import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, RefreshCw } from 'lucide-react';
import { fetchRecap, listDepartments, PAGE_SIZE, type RecapRow } from '@/lib/api';
import { downloadFile, toCsv } from '@/lib/csv';
import { formatDistance } from '@/lib/haversine';
import { formatTime, STATUS_CLASS, STATUS_LABEL } from '@/lib/attendance';
import { CardSkeleton, InlineSpinner } from '@/components/ui/Spinner';

function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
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
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    listDepartments().then(setDepartments).catch(() => undefined);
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

      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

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
                <span className={`badge shrink-0 ${STATUS_CLASS[r.status]}`}>{STATUS_LABEL[r.status]}</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                <span>Masuk {formatTime(r.check_in_at)}</span>
                <span>Pulang {formatTime(r.check_out_at)}</span>
                {r.late_minutes > 0 && <span className="text-amber-700">+{r.late_minutes} mnt</span>}
                {r.early_leave_minutes > 0 && <span className="text-orange-700">-{r.early_leave_minutes} mnt</span>}
                {r.check_in_distance_m != null && <span>{formatDistance(r.check_in_distance_m)}</span>}
                {r.is_mock_location && <span className="font-semibold text-red-700">Lokasi palsu</span>}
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
