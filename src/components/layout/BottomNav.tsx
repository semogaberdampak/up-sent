import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { ClipboardCheck, FilePlus2, History, Home, LayoutDashboard, UserRound } from 'lucide-react';
import type { Role } from '@/types';
import { useAuth } from '@/contexts/AuthContext';

function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    (el as HTMLElement).isContentEditable === true
  );
}

/** Deteksi keyboard virtual terbuka lewat visualViewport. */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const hidden = window.innerHeight - vv.height;
      setOpen(hidden > 150 || (hidden > 80 && isEditableElement(document.activeElement)));
    };
    vv.addEventListener('resize', update);
    window.addEventListener('resize', update);
    window.addEventListener('focusin', update);
    window.addEventListener('focusout', update);
    update();
    return () => {
      vv.removeEventListener('resize', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('focusin', update);
      window.removeEventListener('focusout', update);
    };
  }, []);

  return open;
}

interface NavItem {
  to: string;
  label: string;
  icon: typeof Home;
  end?: boolean;
}

function itemsForRole(role: Role): NavItem[] {
  if (role === 'hrd') {
    return [
      { to: '/', label: 'Beranda', icon: Home, end: true },
      { to: '/approval', label: 'Approval', icon: ClipboardCheck },
      { to: '/hrd', label: 'Rekap', icon: LayoutDashboard },
      { to: '/riwayat', label: 'Riwayat', icon: History },
      { to: '/profil', label: 'Profil', icon: UserRound }
    ];
  }
  if (role === 'kabag') {
    return [
      { to: '/', label: 'Beranda', icon: Home, end: true },
      { to: '/pengajuan', label: 'Ajukan', icon: FilePlus2 },
      { to: '/approval', label: 'Approval', icon: ClipboardCheck },
      { to: '/riwayat', label: 'Riwayat', icon: History },
      { to: '/profil', label: 'Profil', icon: UserRound }
    ];
  }
  return [
    { to: '/', label: 'Beranda', icon: Home, end: true },
    { to: '/pengajuan', label: 'Ajukan', icon: FilePlus2 },
    { to: '/riwayat', label: 'Riwayat', icon: History },
    { to: '/profil', label: 'Profil', icon: UserRound }
  ];
}

export function BottomNav() {
  const { profile } = useAuth();
  const keyboardOpen = useKeyboardOpen();
  if (!profile || keyboardOpen) return null;
  const items = itemsForRole(profile.role);

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white">
      <div
        className="mx-auto flex max-w-md items-stretch justify-around px-1"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors duration-150 active:bg-brand-50 ${
                isActive ? 'text-brand-700' : 'text-slate-500'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <item.icon className={`h-5 w-5 ${isActive ? 'stroke-[2.4]' : ''}`} />
                <span>{item.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
