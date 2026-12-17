import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Profile } from '@/types';
import { fetchCurrentProfile, signInDemo, signInWithEmail, signOut } from '@/lib/api';
import { isSupabaseEnabled, supabase } from '@/lib/supabase';
import { queryClient } from '@/lib/queryClient';

/** Hapus cache data Supabase di service worker agar data pengguna lama tidak tersisa. */
async function clearSupabaseCache(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    await caches.delete('supabase-cache');
  } catch {
    // abaikan: cache mungkin tidak ada
  }
}

/** Kolom profil yang memengaruhi tampilan, presensi, dan shift. */
function profileChanged(a: Profile, b: Profile): boolean {
  return (
    a.full_name !== b.full_name ||
    a.role !== b.role ||
    a.department_id !== b.department_id ||
    (a.section ?? null) !== (b.section ?? null) ||
    (a.placement_type ?? 'pusat') !== (b.placement_type ?? 'pusat') ||
    (a.office_location_id ?? null) !== (b.office_location_id ?? null) ||
    (a.position ?? null) !== (b.position ?? null) ||
    a.leave_quota !== b.leave_quota ||
    (a.is_active ?? true) !== (b.is_active ?? true)
  );
}

interface AuthContextValue {
  profile: Profile | null;
  loading: boolean;
  refresh: () => Promise<void>;
  loginDemo: (id: string) => Promise<void>;
  loginEmail: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const profileRef = useRef<Profile | null>(null);
  const lastRefreshRef = useRef(0);

  const applyProfile = useCallback((next: Profile | null) => {
    const prev = profileRef.current;
    profileRef.current = next;
    setProfile(next);
    // Data HRD/KABAG mengubah penempatan, cabang, atau divisi karyawan:
    // muat ulang data dashboard (lokasi, shift, presensi) tanpa restart aplikasi.
    if (prev && next && profileChanged(prev, next)) {
      void queryClient.invalidateQueries();
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const p = await fetchCurrentProfile();
      applyProfile(p);
    } catch {
      // Gagal jaringan sesaat: pertahankan profil lama agar pengguna tidak ter-logout.
      if (!profileRef.current) applyProfile(null);
    } finally {
      setLoading(false);
    }
  }, [applyProfile]);

  /** Refresh dengan batas minimum 2 detik agar event beruntun tidak membanjiri server. */
  const refreshThrottled = useCallback(() => {
    const now = Date.now();
    if (now - lastRefreshRef.current < 2000) return;
    lastRefreshRef.current = now;
    void refresh();
  }, [refresh]);

  useEffect(() => {
    void refresh();
    if (isSupabaseEnabled && supabase) {
      const { data } = supabase.auth.onAuthStateChange(() => {
        void refresh();
      });
      return () => data.subscription.unsubscribe();
    }
    return undefined;
  }, [refresh]);

  // Realtime profil milik pengguna yang sedang login (Supabase).
  // Event dikirim server hanya untuk baris yang boleh dibaca menurut RLS.
  const profileId = profile?.id ?? null;
  useEffect(() => {
    if (!profileId || !isSupabaseEnabled || !supabase) return;
    const client = supabase;
    const channel = client
      .channel(`profile-${profileId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${profileId}` },
        () => {
          void refresh();
        }
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [profileId, refresh]);

  // Cadangan saat aplikasi kembali ke depan / fokus / online, dan mode demo.
  useEffect(() => {
    const onFocus = () => refreshThrottled();
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshThrottled();
    };
    const onOnline = () => refreshThrottled();
    const onDemoUpdate = () => refreshThrottled();
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'presensi-demo-db-v1' || e.key === null) refreshThrottled();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    window.addEventListener('presensi-demo-updated', onDemoUpdate);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('presensi-demo-updated', onDemoUpdate);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refreshThrottled]);

  const loginDemo = useCallback(async (id: string) => {
    const p = await signInDemo(id);
    applyProfile(p);
  }, [applyProfile]);

  const loginEmail = useCallback(async (email: string, password: string) => {
    const p = await signInWithEmail(email, password);
    applyProfile(p);
  }, [applyProfile]);

  const logout = useCallback(async () => {
    await signOut();
    await clearSupabaseCache();
    queryClient.clear();
    applyProfile(null);
  }, [applyProfile]);

  return (
    <AuthContext.Provider value={{ profile, loading, refresh, loginDemo, loginEmail, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam AuthProvider');
  return ctx;
}
