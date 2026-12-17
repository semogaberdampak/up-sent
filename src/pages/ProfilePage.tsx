import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, LogOut, RefreshCw, UserRound } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { DEMO_MODE } from '@/lib/api';
import { APP_VERSION } from '@/lib/appVersion';
import { InlineSpinner } from '@/components/ui/Spinner';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useTheme } from '@/contexts/ThemeContext';

const ROLE_LABEL = { employee: 'Karyawan', kabag: 'Kepala Bagian (KABAG)', hrd: 'HRD / Admin' } as const;

export default function ProfilePage() {
  const { profile, logout } = useAuth();
  const { theme } = useTheme();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  if (!profile) return null;

  const handleLogout = async () => {
    setBusy(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setBusy(false);
    }
  };

  const resetDemo = () => {
    if (!confirm('Hapus semua data demo di perangkat ini dan mulai ulang?')) return;
    localStorage.removeItem('presensi-demo-db-v1');
    localStorage.removeItem('presensi-demo-user-v1');
    window.location.reload();
  };

  return (
    <div className="space-y-4">
      <div className="card flex items-center gap-4">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-100 text-2xl font-bold text-brand-800">
          {profile.full_name.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold text-slate-900">{profile.full_name}</h1>
          <p className="text-sm text-slate-600">{profile.position || ROLE_LABEL[profile.role]}</p>
          <p className="truncate text-xs text-slate-500">{profile.email || '-'}</p>
        </div>
      </div>

      <div className="card space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <span className="flex items-center gap-2 text-sm text-slate-600">
            <UserRound className="h-4 w-4" /> Peran
          </span>
          <span className="text-sm font-semibold text-slate-900">{ROLE_LABEL[profile.role]}</span>
        </div>
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <span className="text-sm text-slate-600">Divisi</span>
          <span className="text-sm font-semibold text-slate-900">{profile.department?.name || '-'}</span>
        </div>
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <span className="text-sm text-slate-600">Penempatan</span>
          <span className="text-right text-sm font-semibold text-slate-900">
            {profile.placement_type === 'cabang' ? 'Cabang' : 'Pusat'}
            {profile.office_location?.name ? ` - ${profile.office_location.name}` : ''}
          </span>
        </div>
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <span className="text-sm text-slate-600">Bagian</span>
          <span className="text-sm font-semibold text-slate-900">{profile.section || '-'}</span>
        </div>
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <span className="text-sm text-slate-600">Jabatan</span>
          <span className="text-sm font-semibold text-slate-900">{profile.position || '-'}</span>
        </div>
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <span className="flex items-center gap-2 text-sm text-slate-600">
            <CalendarDays className="h-4 w-4" /> Sisa kuota cuti tahunan
          </span>
          <span className="text-sm font-semibold text-brand-700">{profile.leave_quota} hari</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-sm text-slate-600">Versi aplikasi</span>
          <span className="text-sm font-semibold text-slate-900">{APP_VERSION}</span>
        </div>
      </div>

      <div className="card flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">Tema tampilan</p>
          <p className="mt-0.5 text-sm text-slate-600">
            {theme === 'dark' ? 'Mode gelap aktif' : 'Mode terang aktif'}
          </p>
        </div>
        <ThemeToggle />
      </div>

      <div className="card">
        <p className="text-sm font-semibold text-slate-900">Status koneksi data</p>
        <p className="mt-1 text-sm text-slate-600">
          {DEMO_MODE
            ? 'Mode demo lokal. Data disimpan di localStorage perangkat ini.'
            : 'Terhubung ke Supabase (produksi).'}
        </p>
      </div>

      {DEMO_MODE && (
        <button type="button" className="btn-secondary w-full" onClick={resetDemo}>
          <RefreshCw className="h-5 w-5" /> Reset Data Demo
        </button>
      )}

      <button type="button" className="btn-danger w-full" onClick={handleLogout} disabled={busy}>
        {busy ? <InlineSpinner /> : <LogOut className="h-5 w-5" />}
        {busy ? 'Keluar...' : 'Keluar'}
      </button>
    </div>
  );
}
