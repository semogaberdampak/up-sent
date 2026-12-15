import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Clock3, Pencil, Plus } from 'lucide-react';
import type { Shift } from '@/types';
import { listShifts, saveShift } from '@/lib/api';
import { InlineSpinner } from '@/components/ui/Spinner';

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

function toHHMM(t: string): string {
  return t.slice(0, 5);
}

export function ShiftSection() {
  const [list, setList] = useState<Shift[]>([]);
  const [form, setForm] = useState<ShiftForm>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setList(await listShifts());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat shift.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan shift.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="card space-y-3">
        <h2 className="text-sm font-bold text-slate-900">{form.id ? 'Edit Shift' : 'Tambah Shift'}</h2>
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
        <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={form.is_default} onChange={(e) => setForm({ ...form, is_default: e.target.checked })} />
          Jadikan shift default
        </label>

        {error && <p className="error-text">{error}</p>}
        {success && <p className="text-sm text-emerald-700">{success}</p>}

        <div className="flex gap-2">
          <button type="submit" className="btn-primary btn-sm flex-1" disabled={saving}>
            {saving ? <InlineSpinner /> : form.id ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {form.id ? 'Simpan Perubahan' : 'Tambah Shift'}
          </button>
          {form.id && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => { setForm(EMPTY); setError(''); }}>
              Batal
            </button>
          )}
        </div>
      </form>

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
                onClick={() =>
                  setForm({
                    id: s.id,
                    name: s.name,
                    start_time: toHHMM(s.start_time),
                    end_time: toHHMM(s.end_time),
                    late_tolerance_minutes: s.late_tolerance_minutes,
                    is_default: s.is_default
                  })
                }
                aria-label="Edit shift"
              >
                <Pencil className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
