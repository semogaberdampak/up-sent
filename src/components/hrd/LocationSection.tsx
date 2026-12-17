import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Crosshair, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import type { OfficeLocation } from '@/types';
import { deleteOfficeLocation, listEmployees, listOfficeLocations, saveOfficeLocation, type OfficeInput } from '@/lib/api';
import { getCurrentPosition } from '@/lib/geolocation';
import { InlineSpinner } from '@/components/ui/Spinner';
import { Modal } from '@/components/ui/Modal';

const EMPTY: OfficeInput = {
  name: '',
  category: 'cabang',
  latitude: 0,
  longitude: 0,
  radius_meters: 100,
  allow_outside: false,
  is_active: true
};

export function LocationSection() {
  const [list, setList] = useState<OfficeLocation[]>([]);
  const [employeeCounts, setEmployeeCounts] = useState<Record<string, number>>({});
  const [form, setForm] = useState<OfficeInput>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [formOpen, setFormOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [offices, employees] = await Promise.all([listOfficeLocations(), listEmployees()]);
      setList(offices);
      const counts: Record<string, number> = {};
      employees.forEach((e) => {
        if (e.office_location_id) counts[e.office_location_id] = (counts[e.office_location_id] ?? 0) + 1;
      });
      setEmployeeCounts(counts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat lokasi.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const setCoords = async () => {
    setLocating(true);
    setError('');
    try {
      const fix = await getCurrentPosition();
      setForm((f) => ({ ...f, latitude: Number(fix.latitude.toFixed(7)), longitude: Number(fix.longitude.toFixed(7)) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengambil lokasi saat ini.');
    } finally {
      setLocating(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!form.name.trim()) return setError('Nama lokasi wajib diisi.');
    if (!(form.latitude >= -90 && form.latitude <= 90)) return setError('Latitude harus antara -90 dan 90.');
    if (!(form.longitude >= -180 && form.longitude <= 180)) return setError('Longitude harus antara -180 dan 180.');
    if (!(form.radius_meters > 0)) return setError('Radius harus lebih dari 0 meter.');
    setSaving(true);
    try {
      await saveOfficeLocation({ ...form, name: form.name.trim() });
      setSuccess(form.id ? 'Lokasi kantor diperbarui.' : 'Lokasi kantor ditambahkan.');
      setForm(EMPTY);
      setFormOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan lokasi.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Hapus lokasi kantor ini?')) return;
    try {
      await deleteOfficeLocation(id);
      if (form.id === id) setForm(EMPTY);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus lokasi.');
    }
  };

  const openCreate = () => {
    setForm(EMPTY);
    setError('');
    setSuccess('');
    setFormOpen(true);
  };

  const openEdit = (loc: OfficeLocation) => {
    setForm({ ...loc });
    setError('');
    setSuccess('');
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setForm(EMPTY);
    setError('');
  };

  return (
    <div className="space-y-4">
      {success && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}
      {error && !formOpen && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <button type="button" className="btn-primary btn-sm w-full" onClick={openCreate}>
        <Plus className="h-4 w-4" /> Tambah Lokasi / Cabang
      </button>

      <Modal
        open={formOpen}
        onClose={closeForm}
        title={form.id ? 'Edit Lokasi / Cabang' : 'Tambah Lokasi / Cabang'}
        description="Kategori Pusat dan Cabang dipakai sebagai pilihan penempatan karyawan."
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label className="label" htmlFor="loc-name">Nama lokasi / cabang</label>
          <input id="loc-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Cabang Bandung" />
        </div>
        <div>
          <label className="label" htmlFor="loc-category">Kategori</label>
          <select
            id="loc-category"
            className="input"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value as OfficeLocation['category'] })}
          >
            <option value="pusat">Kantor Pusat</option>
            <option value="cabang">Cabang</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="loc-lat">Latitude</label>
            <input
              id="loc-lat"
              type="number"
              step="any"
              className="input"
              value={form.latitude}
              onChange={(e) => setForm({ ...form, latitude: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="label" htmlFor="loc-lon">Longitude</label>
            <input
              id="loc-lon"
              type="number"
              step="any"
              className="input"
              value={form.longitude}
              onChange={(e) => setForm({ ...form, longitude: Number(e.target.value) })}
            />
          </div>
        </div>
        <button type="button" className="btn-secondary btn-sm w-full" onClick={() => void setCoords()} disabled={locating}>
          {locating ? <InlineSpinner /> : <Crosshair className="h-4 w-4" />}
          {locating ? 'Mengambil lokasi...' : 'Gunakan lokasi saat ini'}
        </button>
        <div>
          <label className="label" htmlFor="loc-radius">Radius toleransi (meter)</label>
          <input
            id="loc-radius"
            type="number"
            min={1}
            className="input"
            value={form.radius_meters}
            onChange={(e) => setForm({ ...form, radius_meters: Number(e.target.value) })}
          />
        </div>
        <label className="check-row">
          <input
            type="checkbox"
            checked={form.allow_outside}
            onChange={(e) => setForm({ ...form, allow_outside: e.target.checked })}
          />
          Izinkan absen di luar radius sebagai &quot;Dinas Luar&quot;
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
          />
          Lokasi aktif
        </label>

          {error && <p className="error-text">{error}</p>}

          <div className="flex gap-2">
            <button type="submit" className="btn-primary btn-sm flex-1" disabled={saving}>
              {saving ? <InlineSpinner /> : form.id ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {form.id ? 'Simpan Perubahan' : 'Tambah Lokasi'}
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={closeForm} disabled={saving}>
              Batal
            </button>
          </div>
        </form>
      </Modal>

      {loading ? (
        <div className="skeleton h-24 w-full" />
      ) : (
        <div className="space-y-2">
          {list.map((loc) => (
            <div key={loc.id} className="card p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <MapPin className="h-4 w-4 text-brand-700" /> {loc.name}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    <span className="font-semibold text-brand-700">
                      {loc.category === 'pusat' ? 'Pusat' : 'Cabang'}
                    </span>{' '}
                    • {loc.latitude}, {loc.longitude} • radius {loc.radius_meters} m
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {loc.is_active ? 'Aktif' : 'Nonaktif'} • {loc.allow_outside ? 'Dinas luar diizinkan' : 'Blokir di luar radius'} •{' '}
                    {employeeCounts[loc.id] ?? 0} karyawan
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-all duration-150 active:scale-95"
                    onClick={() => openEdit(loc)}
                    aria-label="Edit lokasi"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-red-200 text-red-600 transition-all duration-150 active:scale-95"
                    onClick={() => void handleDelete(loc.id)}
                    aria-label="Hapus lokasi"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
