import { createClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseEnabled = Boolean(url && anonKey);
export const supabase = isSupabaseEnabled ? createClient(url, anonKey) : null;
export const SUPABASE_BUCKET = 'attendance-proofs';
