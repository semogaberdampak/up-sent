import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarOff, Plus, Trash2 } from 'lucide-react';
import type { Holiday } from '@/types';
import { addHoliday, deleteHoliday, listHolidays } from '@/lib/api';
import { InlineSpinner } from '@/components/ui/Spinner';
import { Modal } from '@/components/ui/Modal';

export function HolidaySection() {
  const [list, setList] = useState<Holiday[]>([]);
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [formOpen, setFormOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setList(await listHolidays());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat hari libur.');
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
    if (!date) return setError('Tanggal libur wajib diisi.');
    if (!name.trim()) return setError('Nama hari libur wajib diisi.');
    setSaving(true);
    try {
      await addHoliday(date, name);
      setSuccess('Hari libur ditambahkan.');
      setDate('');
      setName('');
      setFormOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah hari libur.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Hapus hari libur ini?')) return;
    try {
      await deleteHoliday(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus hari libur.');
    }
  };

  const openForm = () => {
    setError('');
    setSuccess('');
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setError('');
  };

  return (
    <div className="space-y-4">
      {success && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}
      {error && !formOpen && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <button type="button" className="btn-primary btn-sm w-full" onClick={openForm}>
        <Plus className="h-4 w-4" /> Tambah Hari Libur
      </button>

      <Modal open={formOpen} onClose={closeForm} title="Tambah Hari Libur" description="Hari libur nasional atau cuti bersama.">
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="hol-date">Tanggal</label>
            <input id="hol-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="hol-name">Nama</label>
            <input id="hol-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Hari Raya" />
          </div>
        </div>
          {error && <p className="error-text">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" className="btn-primary btn-sm flex-1" disabled={saving}>
              {saving ? <InlineSpinner /> : <Plus className="h-4 w-4" />}
              {saving ? 'Menyimpan...' : 'Tambah Hari Libur'}
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={closeForm} disabled={saving}>
              Batal
            </button>
          </div>
        </form>
      </Modal>

      {loading ? (
        <div className="skeleton h-20 w-full" />
      ) : list.length === 0 ? (
        <div className="card py-6 text-center text-sm text-slate-500">Belum ada hari libur.</div>
      ) : (
        <div className="space-y-2">
          {list.map((h) => (
            <div key={h.id} className="card flex items-center justify-between gap-2 p-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <CalendarOff className="h-4 w-4 shrink-0 text-red-600" />
                  <span className="truncate">{h.name}</span>
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {new Date(`${h.holiday_date}T00:00:00`).toLocaleDateString('id-ID', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric'
                  })}
                </p>
              </div>
              <button
                type="button"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-red-200 text-red-600 transition-all duration-150 active:scale-95"
                onClick={() => void handleDelete(h.id)}
                aria-label="Hapus hari libur"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
