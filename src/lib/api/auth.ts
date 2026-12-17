import type { Profile } from '@/types';
import { supabase, isSupabaseEnabled } from '@/lib/supabase';
import { loadDb, getDemoUserId, setDemoUserId } from '@/lib/demoStore';
import { PROFILE_SELECT, withDepartment } from './shared';

/* ---------------- AUTH ---------------- */

async function fetchProfileById(userId: string): Promise<Profile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('profiles').select(PROFILE_SELECT).eq('id', userId).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Profile | null) ?? null;
}

export async function fetchCurrentProfile(): Promise<Profile | null> {
  if (isSupabaseEnabled && supabase) {
    const { data } = await supabase.auth.getUser();
    if (!data.user) return null;
    return fetchProfileById(data.user.id);
  }
  const id = getDemoUserId();
  if (!id) return null;
  const db = loadDb();
  const p = db.profiles.find((x) => x.id === id);
  return p ? withDepartment(p, db) : null;
}

export async function signInDemo(profileId: string): Promise<Profile> {
  const db = loadDb();
  const p = db.profiles.find((x) => x.id === profileId);
  if (!p) throw new Error('Akun demo tidak ditemukan.');
  setDemoUserId(p.id);
  return withDepartment(p, db);
}

export async function signInWithEmail(email: string, password: string): Promise<Profile> {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
  const profile = await fetchProfileById(data.user.id);
  if (!profile) throw new Error('Profil belum dibuat. Hubungi HRD.');
  return profile;
}

export async function signOut(): Promise<void> {
  if (supabase) await supabase.auth.signOut();
  setDemoUserId(null);
}

export async function listDemoAccounts(): Promise<Profile[]> {
  const db = loadDb();
  return db.profiles.map((p) => withDepartment(p, db));
}
