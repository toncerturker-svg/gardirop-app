-- ============================================================================
-- ATELIER — DİJİTAL GARDIROP VE STİL STÜDYOSU
-- SUPABASE VERİTABANI, STORAGE VE KATI RLS KURULUM BETİĞİ
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. TABLO: wardrobe_items (Gardırop ve İstek Listesi Parçaları - Silüet & Barkod Odaklı)
-- ----------------------------------------------------------------------------
create table if not exists public.wardrobe_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  brand text not null default '',
  category text not null check (category in ('Üst Giyim', 'Alt Giyim', 'Dış Giyim', 'Ayakkabı', 'Aksesuar')),
  color text not null default 'Ekru',
  hex_color text not null default '#B5B5B5',
  fit text not null default 'Regular',
  collar_cut text not null default '',
  size text not null default '',
  barcode text not null default '',
  fabric text not null default '-',
  care_guide text not null default '',
  price numeric(12, 2) not null default 0,
  image_url text not null,
  status text not null default 'owned' check (status in ('owned', 'wishlist')),
  product_url text,
  needs_details boolean not null default false,
  is_clean boolean not null default true,
  wear_count integer not null default 0 check (wear_count >= 0),
  last_worn_at timestamptz,
  created_at timestamptz not null default now()
);

-- Mevcut kurulumlar için güvenli kolon yükseltmeleri (idempotent)
alter table public.wardrobe_items
  add column if not exists brand text not null default '';

alter table public.wardrobe_items
  add column if not exists collar_cut text not null default '';

alter table public.wardrobe_items
  add column if not exists size text not null default '';

alter table public.wardrobe_items
  add column if not exists barcode text not null default '';

alter table public.wardrobe_items
  add column if not exists needs_details boolean not null default false;

create index if not exists idx_wardrobe_items_user_status
  on public.wardrobe_items(user_id, status, is_clean);

-- ----------------------------------------------------------------------------
-- 2. TABLO: custom_styles (Kaydedilmiş Özel Stil Kurguları)
-- ----------------------------------------------------------------------------
create table if not exists public.custom_styles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  tags text[] not null default '{}',
  custom_note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_custom_styles_user
  on public.custom_styles(user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 3. TABLO: saved_outfits (Kaydedilmiş Kombinler & AI Puanları)
-- ----------------------------------------------------------------------------
create table if not exists public.saved_outfits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  item_ids uuid[] not null default '{}',
  ai_score numeric(4, 1),
  ai_feedback text,
  created_at timestamptz not null default now()
);

create index if not exists idx_saved_outfits_user
  on public.saved_outfits(user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 4. TABLO: weekly_plans (Haftalık Kombin Planlayıcı)
-- ----------------------------------------------------------------------------
create table if not exists public.weekly_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plan_date date not null,
  note text not null default '',
  item_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  constraint weekly_plans_user_date_unique unique (user_id, plan_date)
);

create index if not exists idx_weekly_plans_user_date
  on public.weekly_plans(user_id, plan_date asc);

-- ============================================================================
-- KATI ROW LEVEL SECURITY (RLS) POLİTİKALARI
-- ============================================================================

alter table public.wardrobe_items enable row level security;
alter table public.custom_styles enable row level security;
alter table public.saved_outfits enable row level security;
alter table public.weekly_plans enable row level security;

drop policy if exists "wardrobe_items_select_own" on public.wardrobe_items;
create policy "wardrobe_items_select_own"
  on public.wardrobe_items for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "wardrobe_items_insert_own" on public.wardrobe_items;
create policy "wardrobe_items_insert_own"
  on public.wardrobe_items for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "wardrobe_items_update_own" on public.wardrobe_items;
create policy "wardrobe_items_update_own"
  on public.wardrobe_items for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "wardrobe_items_delete_own" on public.wardrobe_items;
create policy "wardrobe_items_delete_own"
  on public.wardrobe_items for delete
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "custom_styles_select_own" on public.custom_styles;
create policy "custom_styles_select_own"
  on public.custom_styles for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "custom_styles_insert_own" on public.custom_styles;
create policy "custom_styles_insert_own"
  on public.custom_styles for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "custom_styles_update_own" on public.custom_styles;
create policy "custom_styles_update_own"
  on public.custom_styles for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "custom_styles_delete_own" on public.custom_styles;
create policy "custom_styles_delete_own"
  on public.custom_styles for delete
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "saved_outfits_select_own" on public.saved_outfits;
create policy "saved_outfits_select_own"
  on public.saved_outfits for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "saved_outfits_insert_own" on public.saved_outfits;
create policy "saved_outfits_insert_own"
  on public.saved_outfits for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "saved_outfits_update_own" on public.saved_outfits;
create policy "saved_outfits_update_own"
  on public.saved_outfits for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "saved_outfits_delete_own" on public.saved_outfits;
create policy "saved_outfits_delete_own"
  on public.saved_outfits for delete
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "weekly_plans_select_own" on public.weekly_plans;
create policy "weekly_plans_select_own"
  on public.weekly_plans for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "weekly_plans_insert_own" on public.weekly_plans;
create policy "weekly_plans_insert_own"
  on public.weekly_plans for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "weekly_plans_update_own" on public.weekly_plans;
create policy "weekly_plans_update_own"
  on public.weekly_plans for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "weekly_plans_delete_own" on public.weekly_plans;
create policy "weekly_plans_delete_own"
  on public.weekly_plans for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- STORAGE BUCKET: wardrobe-images (Özel / Private Bucket + Katı RLS)
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'wardrobe-images',
  'wardrobe-images',
  false,
  10485760,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "wardrobe_images_select_own" on storage.objects;
create policy "wardrobe_images_select_own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'wardrobe-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "wardrobe_images_insert_own" on storage.objects;
create policy "wardrobe_images_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'wardrobe-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "wardrobe_images_update_own" on storage.objects;
create policy "wardrobe_images_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'wardrobe-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'wardrobe-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "wardrobe_images_delete_own" on storage.objects;
create policy "wardrobe_images_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'wardrobe-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
