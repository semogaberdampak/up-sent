import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, LogIn, ShieldCheck, Smartphone } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { DEMO_MODE, listDemoAccounts } from '@/lib/api';
import { APP_VERSION } from '@/lib/appVersion';
import type { Profile } from '@/types';
import { InlineSpinner } from '@/components/ui/Spinner';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

const ROLE_LABEL = { employee: 'Karyawan / Staf', kabag: 'Kepala Bagian (KABAG)', hrd: 'HRD / Admin' } as const;

export default function LoginPage() {
  const navigate = useNavigate();
  const { loginDemo, loginEmail } = useAuth();
  const [accounts, setAccounts] = useState<Profile[]>([]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (DEMO_MODE) {
      listDemoAccounts().then(setAccounts).catch(() => setError('Gagal memuat akun demo.'));
    }
  }, []);

  const handleDemoLogin = async (id: string) => {
    setError('');
    setLoadingId(id);
    try {
      await loginDemo(id);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk.');
    } finally {
      setLoadingId(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Email dan kata sandi wajib diisi.');
      return;
    }
    setLoading(true);
    try {
      await loginEmail(email.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-start justify-center bg-slate-100 px-4 py-6">
      <div className="w-full max-w-md">
        <div className="mb-2 flex justify-end">
          <ThemeToggle />
        </div>
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-purple text-white shadow-[0_10px_28px_rgba(255,95,207,0.45)]">
            <ShieldCheck className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Presensi Karyawan</h1>
          <p className="mt-1 text-sm text-slate-600">Sistem presensi &amp; manajemen kehadiran</p>
          <div className="mt-3 h-1.5 w-24 rounded-full bg-gradient-to-r from-accent-purple via-accent-pink to-accent-yellow" />
        </div>

        <div className="card">
          {DEMO_MODE ? (
            <>
              <div className="mb-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
                <Smartphone className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  <strong>Mode demo</strong> — data tersimpan di perangkat ini. Pilih salah satu akun untuk
                  mencoba. Hubungkan Supabase lewat file <code>.env</code> untuk mode produksi.
                </p>
              </div>

              <p className="label">Masuk sebagai</p>
              <div className="space-y-2">
                {accounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => handleDemoLogin(acc.id)}
                    disabled={loadingId !== null}
                    className="flex min-h-touch w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition-all duration-150 hover:bg-slate-50 active:scale-95 disabled:opacity-60"
                  >
                    <span>
                      <span className="block text-sm font-semibold text-slate-900">{acc.full_name}</span>
                      <span className="block text-xs text-slate-500">
                        {ROLE_LABEL[acc.role]}
                        {acc.department?.name ? ` • ${acc.department.name}` : ''}
                        {acc.office_location?.name ? ` • ${acc.office_location.name}` : ''}
                      </span>
                    </span>
                    {loadingId === acc.id ? (
                      <InlineSpinner className="h-5 w-5 text-brand-700" />
                    ) : (
                      <LogIn className="h-5 w-5 text-brand-700" />
                    )}
                  </button>
                ))}
                {accounts.length === 0 && !error && (
                  <div className="space-y-2">
                    <div className="skeleton h-14 w-full" />
                    <div className="skeleton h-14 w-full" />
                  </div>
                )}
              </div>
            </>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="label" htmlFor="email">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="username"
                  className="input"
                  placeholder="nama@perusahaan.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoFocus
                />
              </div>
              <div>
                <label className="label" htmlFor="password">
                  Kata Sandi
                </label>
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  className="input"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="btn-primary w-full" disabled={loading}>
                {loading ? <InlineSpinner /> : <KeyRound className="h-5 w-5" />}
                {loading ? 'Memproses...' : 'Masuk'}
              </button>
            </form>
          )}

          {error && <p className="error-text">{error}</p>}
        </div>

        <p className="mt-4 text-center text-xs text-slate-500">
          Versi {APP_VERSION} • PWA siap build APK Android
        </p>
      </div>
    </div>
  );
}
