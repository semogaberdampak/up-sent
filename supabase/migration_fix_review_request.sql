-- Perbaikan fungsi review_request untuk database Supabase yang sudah berjalan.
-- Jalankan di Supabase -> SQL Editor.
-- Masalah: parameter teks dikirim ke kolom status bertipe enum request_status,
-- sehingga muncul error: column "status" is of type request_status but expression is of type text.

create or replace function public.review_request(
  p_table text,
  p_id uuid,
  p_action text,          -- 'approve' | 'reject'
  p_reason text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_role public.user_role := public.current_user_role();
  v_emp uuid;
  v_dept uuid;
  v_status public.request_status;
begin
  if p_table not in ('leave_requests', 'overtime_requests', 'attendance_corrections') then
    raise exception 'Tabel tidak dikenal';
  end if;

  execute format('select employee_id, status from public.%I where id = $1 for update', p_table)
    into v_emp, v_status using p_id;
  if v_emp is null then raise exception 'Pengajuan tidak ditemukan'; end if;

  if v_role = 'kabag' then
    select department_id into v_dept from public.profiles where id = v_emp;
    if v_dept is distinct from public.current_kabag_department_id() then
      raise exception 'Bukan anggota divisi Anda';
    end if;
    if v_status <> 'pending_kabag' then raise exception 'Status tidak valid untuk KABAG'; end if;
    if p_action = 'approve' then
      execute format('update public.%I set status = $2::public.request_status, kabag_id = auth.uid(), kabag_reviewed_at = now() where id = $1', p_table)
        using p_id, 'pending_hrd';
    else
      execute format('update public.%I set status = $2::public.request_status, rejection_reason = $3, kabag_id = auth.uid(), kabag_reviewed_at = now() where id = $1', p_table)
        using p_id, 'rejected', p_reason;
    end if;
  elsif v_role = 'hrd' then
    if v_status not in ('pending_hrd', 'pending_kabag') then raise exception 'Status tidak valid untuk HRD'; end if;
    if p_action = 'approve' then
      execute format('update public.%I set status = $2::public.request_status, hrd_id = auth.uid(), hrd_reviewed_at = now() where id = $1', p_table)
        using p_id, 'approved';
    else
      execute format('update public.%I set status = $2::public.request_status, rejection_reason = $3, hrd_id = auth.uid(), hrd_reviewed_at = now() where id = $1', p_table)
        using p_id, 'rejected', p_reason;
    end if;
  else
    raise exception 'Hanya KABAG atau HRD yang dapat menyetujui';
  end if;
end $$;
