import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Megaphone, Plus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import type { Announcement, Role } from '@/types';
import { createAnnouncement, listAllAnnouncements, setAnnouncementActive } from '@/lib/api';
import { InlineSpinner } from '@/components/ui/Spinner';

const ROLE_LABEL: Record<Role, string> = { employee: 'Karyawan', kabag: 'KABAG', hrd: 'HRD' };

export function AnnouncementSection() {
  const { profile } = useAuth();
  const [list, setList] = useState<Announcement[]>([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [target, setTarget] = useState<'' | Role>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setList(await listAllAnnouncements());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pengumuman.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      await createAnnouncement({ title, content, target_role: target || null }, profile);
      setSuccess('Pengumuman berhasil dipublikasikan.');
      setTitle('');
      setContent('');
      setTarget('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat pengumuman.');
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (item: Announcement) => {
    setBusyId(item.id);
    setError('');
    try {
      await setAnnouncementActive(item.id, !item.is_active);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status pengumuman.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="card space-y-3">
        <h2 className="text-sm font-bold text-slate-900">Buat Pengumuman</h2>
        <div>
          <label className="label" htmlFor="ann-title">Judul</label>
          <input id="ann-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Info libur nasional" />
        </div>
        <div>
          <label className="label" htmlFor="ann-content">Isi</label>
          <textarea id="ann-content" className="input min-h-[88px] py-2" value={content} onChange={(e) => setContent(e.target.value)} placeholder="Tulis isi pengumuman..." />
        </div>
        <div>
          <label className="label" htmlFor="ann-target">Target pembaca</label>
          <select id="ann-target" className="input" value={target} onChange={(e) => setTarget(e.target.value as '' | Role)}>
            <option value="">Semua</option>
            <option value="employee">Karyawan</option>
            <option value="kabag">KABAG</option>
            <option value="hrd">HRD</option>
          </select>
        </div>
        {error && <p className="error-text">{error}</p>}
        {success && <p className="text-sm text-emerald-700">{success}</p>}
        <button type="submit" className="btn-primary btn-sm w-full" disabled={saving}>
          {saving ? <InlineSpinner /> : <Plus className="h-4 w-4" />}
          {saving ? 'Menyimpan...' : 'Publikasikan'}
        </button>
      </form>

      {loading ? (
        <div className="skeleton h-24 w-full" />
      ) : list.length === 0 ? (
        <div className="card py-6 text-center text-sm text-slate-500">Belum ada pengumuman.</div>
      ) : (
        <div className="space-y-2">
          {list.map((a) => (
            <div key={a.id} className="card p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <Megaphone className="h-4 w-4 shrink-0 text-sky-700" /> {a.title}
                </p>
                <span className={`badge shrink-0 ${a.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                  {a.is_active ? 'Aktif' : 'Nonaktif'}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-600">{a.content}</p>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  {a.target_role ? ROLE_LABEL[a.target_role] : 'Semua'} •{' '}
                  {new Date(a.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                </span>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={busyId === a.id}
                  onClick={() => void toggle(a)}
                >
                  {busyId === a.id ? <InlineSpinner /> : null}
                  {a.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
