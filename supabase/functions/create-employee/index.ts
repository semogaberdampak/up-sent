// Supabase Edge Function: create-employee
// Hanya HRD yang boleh membuat akun karyawan.
// Secret yang dipakai hanya di server:
//   SUPABASE_PUBLISHABLE_KEY = sb_publishable_...
//   SUPABASE_SECRET_KEY      = sb_secret_... (JANGAN taruh di frontend)
// SUPABASE_URL sudah tersedia otomatis di Supabase Edge Functions.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Metode tidak didukung.' }, 405);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const publishableKey = Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
    const secretKey = Deno.env.get('SUPABASE_SECRET_KEY');
    if (!supabaseUrl || !publishableKey || !secretKey) {
      return json({ error: 'Secret Edge Function belum lengkap: SUPABASE_PUBLISHABLE_KEY dan SUPABASE_SECRET_KEY wajib diisi.' }, 500);
    }

    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!token) return json({ error: 'Sesi login tidak ditemukan.' }, 401);

    const userClient = createClient(supabaseUrl, publishableKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return json({ error: 'Sesi login tidak valid.' }, 401);

    const admin = createClient(supabaseUrl, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    const { data: caller, error: callerError } = await admin
      .from('profiles')
      .select('role')
      .eq('id', userData.user.id)
      .maybeSingle();
    if (callerError) return json({ error: callerError.message }, 500);
    if (caller?.role !== 'hrd') return json({ error: 'Hanya HRD yang dapat menambah karyawan.' }, 403);

    const body = await req.json();
    const fullName = String(body.full_name ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const role = String(body.role ?? 'employee');
    const placement = String(body.placement_type ?? 'pusat');
    const officeId = body.office_location_id ? String(body.office_location_id) : null;
    const departmentId = body.department_id ? String(body.department_id) : null;
    const position = String(body.position ?? '').trim();
    const leaveQuota = Number(body.leave_quota ?? 12);
    const isActive = body.is_active !== false;

    if (!fullName) return json({ error: 'Nama karyawan wajib diisi.' }, 400);
    if (!email) return json({ error: 'Email wajib diisi.' }, 400);
    if (password.length < 6) return json({ error: 'Password minimal 6 karakter.' }, 400);
    if (!['employee', 'kabag', 'hrd'].includes(role)) return json({ error: 'Peran tidak valid.' }, 400);
    if (!['pusat', 'cabang'].includes(placement)) return json({ error: 'Penempatan tidak valid.' }, 400);
    if (!(leaveQuota >= 0)) return json({ error: 'Kuota cuti tidak boleh negatif.' }, 400);
    if (placement === 'cabang' && !officeId) return json({ error: 'Pilih cabang untuk penempatan Cabang.' }, 400);

    if (officeId) {
      const { data: office, error: officeError } = await admin
        .from('office_locations')
        .select('id, category')
        .eq('id', officeId)
        .maybeSingle();
      if (officeError) return json({ error: officeError.message }, 500);
      if (!office) return json({ error: 'Lokasi/cabang tidak ditemukan.' }, 400);
      if (office.category !== placement) {
        return json({ error: 'Lokasi tidak sesuai dengan kategori penempatan.' }, 400);
      }
    }

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName }
    });
    if (createError || !created.user) {
      return json({ error: createError?.message ?? 'Gagal membuat akun login.' }, 400);
    }

    const { error: updateError } = await admin
      .from('profiles')
      .update({
        full_name: fullName,
        email,
        role,
        department_id: departmentId,
        placement_type: placement,
        office_location_id: officeId,
        position,
        leave_quota: leaveQuota,
        is_active: isActive
      })
      .eq('id', created.user.id);

    if (updateError) {
      await admin.auth.admin.deleteUser(created.user.id);
      return json({ error: updateError.message }, 500);
    }

    return json({ id: created.user.id });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Terjadi kesalahan.' }, 500);
  }
});
