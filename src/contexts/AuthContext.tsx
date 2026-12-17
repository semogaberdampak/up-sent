import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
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

  const refresh = useCallback(async () => {
    try {
      const p = await fetchCurrentProfile();
      setProfile(p);
    } catch {
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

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

  const loginDemo = useCallback(async (id: string) => {
    const p = await signInDemo(id);
    setProfile(p);
  }, []);

  const loginEmail = useCallback(async (email: string, password: string) => {
    const p = await signInWithEmail(email, password);
    setProfile(p);
  }, []);

  const logout = useCallback(async () => {
    await signOut();
    await clearSupabaseCache();
    queryClient.clear();
    setProfile(null);
  }, []);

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
