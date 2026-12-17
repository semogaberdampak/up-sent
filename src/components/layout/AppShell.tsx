import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { BottomNav } from '@/components/layout/BottomNav';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

const ROLE_LABEL = { employee: 'Karyawan', kabag: 'Kepala Bagian', hrd: 'HRD / Admin' } as const;

export function AppShell() {
  const { profile } = useAuth();
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  if (!profile) return null;

  return (
    <div className="min-h-dvh bg-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-md items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-purple text-white shadow-[0_4px_12px_rgba(255,95,207,0.4)]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <p className="text-sm font-bold text-slate-900">Presensi Karyawan</p>
              <p className="text-[11px] text-slate-500">{ROLE_LABEL[profile.role]}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-800">
              {profile.full_name.slice(0, 1).toUpperCase()}
            </div>
          </div>
        </div>
      </header>

      <main
        className="mx-auto max-w-md px-4 pt-4"
        style={{ paddingBottom: 'calc(64px + env(safe-area-inset-bottom))' }}
      >
        <Outlet />
      </main>

      <BottomNav />
    </div>
  );
}
