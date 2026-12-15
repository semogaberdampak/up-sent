-- Migrasi untuk database Supabase yang sudah berjalan.
-- Jalankan di Supabase -> SQL Editor sebelum memakai fitur penempatan Pusat/Cabang.

alter table public.office_locations
  add column if not exists category text not null default 'pusat';

do $$ begin
  alter table public.office_locations
    add constraint office_locations_category_check check (category in ('pusat', 'cabang'));
exception when duplicate_object then null; end $$;

alter table public.profiles
  add column if not exists placement_type text not null default 'pusat';

do $$ begin
  alter table public.profiles
    add constraint profiles_placement_type_check check (placement_type in ('pusat', 'cabang'));
exception when duplicate_object then null; end $$;

alter table public.profiles
  add column if not exists office_location_id uuid references public.office_locations(id) on delete set null;

create index if not exists idx_profiles_office_location on public.profiles (office_location_id);

-- Lokasi lama yang namanya mengandung "pusat" tetap berkategori pusat.
-- Lokasi lain dianggap cabang.
update public.office_locations
  set category = case when lower(name) like '%pusat%' then 'pusat' else 'cabang' end;

-- Profil lama tanpa lokasi ditempatkan ke kantor pusat aktif pertama.
update public.profiles p
  set office_location_id = (
    select o.id from public.office_locations o
    where o.is_active and o.category = 'pusat'
    order by o.created_at
    limit 1
  )
  where p.office_location_id is null;
