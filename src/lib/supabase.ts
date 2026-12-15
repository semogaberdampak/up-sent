import { createClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const publishableKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();

// Only the publishable key (sb_publishable_...) is allowed in the frontend.
// Legacy anon/service_role JWT keys (eyJ...) and secret keys (sb_secret_...) are rejected.
const isPublishableKey = publishableKey.startsWith('sb_publishable_');
if (publishableKey && !isPublishableKey) {
  console.error('Invalid Supabase key. Use the publishable key (sb_publishable_...), not a legacy or secret key.');
}

export const isSupabaseEnabled = Boolean(url && isPublishableKey);
export const supabase = isSupabaseEnabled ? createClient(url, publishableKey) : null;
export const SUPABASE_BUCKET = 'attendance-proofs';
