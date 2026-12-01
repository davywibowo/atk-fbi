-- =====================================================================
-- ATK Management System — SETUP DATABASE LENGKAP (semua migrasi berurutan)
-- DIBUAT OTOMATIS oleh scripts/bundle-migrations.sh — jangan diedit manual.
-- Tempel seluruh isi berkas ini di Supabase → SQL Editor → Run.
-- JANGAN jalankan di proyek yang sudah berisi data (gunakan migrasi satu per satu).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 20260101000001_schema.sql
-- ---------------------------------------------------------------------
-- =====================================================================
-- ATK Management System — Migrasi 1: Skema
-- =====================================================================
-- Prinsip:
--  * Stok disimpan dalam SATUAN DASAR (integer).
--  * Riwayat transaksi/pergerakan stok bersifat permanen (tidak ada DELETE).
--  * Data master memakai status/arsip, bukan penghapusan.
-- =====================================================================

create extension if not exists pg_trgm with schema extensions;

-- ---------- Tipe enum ----------
create type public.movement_type as enum ('in', 'out', 'adjustment', 'reversal');
create type public.product_status as enum ('active', 'archived');
create type public.employee_status as enum ('active', 'inactive');
create type public.transaction_status as enum ('completed', 'reversed');

-- ---------- roles ----------
create table public.roles (
  code        text primary key,
  name        text not null,
  description text
);

insert into public.roles (code, name, description) values
  ('super_admin', 'Super Admin', 'Akses penuh: pengguna, master data, inventori, transaksi, laporan, audit log'),
  ('admin_atk',   'Admin ATK',   'Kelola produk, karyawan, stok masuk, pengambilan, dan laporan'),
  ('viewer',      'Viewer / Manajemen', 'Hanya melihat dashboard, stok, riwayat, dan laporan');

-- ---------- profiles (1:1 dengan auth.users) ----------
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  full_name  text not null default '',
  email      text,
  role_code  text not null default 'viewer' references public.roles (code),
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- departments ----------
create table public.departments (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (btrim(name) <> ''),
  name_normalized text generated always as (lower(regexp_replace(btrim(name), '\s+', ' ', 'g'))) stored,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index departments_name_normalized_key on public.departments (name_normalized);

-- ---------- categories ----------
create table public.categories (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (btrim(name) <> ''),
  name_normalized text generated always as (lower(regexp_replace(btrim(name), '\s+', ' ', 'g'))) stored,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index categories_name_normalized_key on public.categories (name_normalized);

-- ---------- employees ----------
create table public.employees (
  id              uuid primary key default gen_random_uuid(),
  employee_code   text check (employee_code is null or btrim(employee_code) <> ''),
  full_name       text not null check (btrim(full_name) <> ''),
  -- Nama ternormalisasi: mencegah duplikat akibat huruf besar/kecil & spasi ganda
  name_normalized text generated always as (lower(regexp_replace(btrim(full_name), '\s+', ' ', 'g'))) stored,
  department_id   uuid not null references public.departments (id),
  status          public.employee_status not null default 'active',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index employees_name_normalized_key on public.employees (name_normalized);
create unique index employees_code_key on public.employees (lower(employee_code)) where employee_code is not null;
create index employees_department_idx on public.employees (department_id);
create index employees_name_trgm_idx on public.employees using gin (name_normalized extensions.gin_trgm_ops);

-- ---------- products ----------
create table public.products (
  id                   uuid primary key default gen_random_uuid(),
  sku                  text not null check (btrim(sku) <> ''),
  name                 text not null check (btrim(name) <> ''),
  category_id          uuid references public.categories (id),
  description          text,
  current_stock        integer not null default 0,   -- selalu dalam satuan dasar
  min_stock            integer not null default 0 check (min_stock >= 0),
  allow_negative_stock boolean not null default false, -- hanya Super Admin yang boleh mengubah
  status               public.product_status not null default 'active',
  created_by           uuid references public.profiles (id),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint products_stock_nonnegative check (allow_negative_stock or current_stock >= 0)
);
create unique index products_sku_key on public.products (lower(sku));
create index products_category_idx on public.products (category_id);
create index products_status_idx on public.products (status);
create index products_name_trgm_idx on public.products using gin (lower(name) extensions.gin_trgm_ops);

-- ---------- product_units (satuan dasar + satuan alternatif beserta harga) ----------
create table public.product_units (
  id             uuid primary key default gen_random_uuid(),
  product_id     uuid not null references public.products (id),
  unit_name      text not null check (btrim(unit_name) <> ''),
  conversion_qty integer not null check (conversion_qty >= 1), -- jumlah satuan dasar per 1 unit ini
  price          numeric(14,2) not null check (price >= 0),    -- harga per 1 unit ini
  is_base        boolean not null default false,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint product_units_base_conversion check (not is_base or conversion_qty = 1),
  constraint product_units_base_active check (not is_base or is_active)
);
create unique index product_units_name_key on public.product_units (product_id, lower(btrim(unit_name)));
create unique index product_units_one_base_key on public.product_units (product_id) where is_base;

-- ---------- transactions (header pengambilan) ----------
create table public.transactions (
  id               uuid primary key default gen_random_uuid(),
  transaction_no   text not null unique,
  transaction_date date not null,
  employee_id      uuid not null references public.employees (id),
  department_id    uuid not null references public.departments (id),
  -- Snapshot nama agar riwayat tidak berubah bila master data diedit
  employee_name    text not null,
  department_name  text not null,
  total_amount     numeric(14,2) not null default 0 check (total_amount >= 0),
  notes            text,
  status           public.transaction_status not null default 'completed',
  idempotency_key  uuid unique,          -- mencegah submit ganda
  created_by       uuid not null references public.profiles (id),
  created_at       timestamptz not null default now(),
  reversed_by      uuid references public.profiles (id),
  reversed_at      timestamptz,
  reversal_reason  text,
  constraint transactions_reversal_consistency check ((status = 'reversed') = (reversed_at is not null))
);
create index transactions_date_idx on public.transactions (transaction_date desc);
create index transactions_employee_date_idx on public.transactions (employee_id, transaction_date desc);
create index transactions_department_date_idx on public.transactions (department_id, transaction_date desc);
create index transactions_status_date_idx on public.transactions (status, transaction_date desc);

-- ---------- transaction_details (baris + snapshot harga) ----------
create table public.transaction_details (
  id             uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions (id),
  line_no        integer not null,
  product_id     uuid not null references public.products (id),
  unit_id        uuid not null references public.product_units (id),
  product_sku    text not null,
  product_name   text not null,
  unit_name      text not null,
  conversion_qty integer not null check (conversion_qty >= 1),
  quantity       integer not null check (quantity > 0),       -- jumlah dalam satuan yang dipilih
  quantity_base  integer not null check (quantity_base > 0),  -- jumlah dalam satuan dasar
  unit_price     numeric(14,2) not null check (unit_price >= 0), -- snapshot harga saat transaksi
  subtotal       numeric(14,2) not null check (subtotal >= 0),
  unique (transaction_id, line_no)
);
create index transaction_details_product_idx on public.transaction_details (product_id);

-- ---------- stock_movements (buku besar stok, append-only) ----------
create table public.stock_movements (
  id                   uuid primary key default gen_random_uuid(),
  product_id           uuid not null references public.products (id),
  movement_type        public.movement_type not null,
  reason               text not null,
  quantity_base        integer not null check (quantity_base <> 0), -- bertanda: + masuk, - keluar
  input_quantity       integer,
  input_unit_name      text,
  input_conversion_qty integer,
  stock_before         integer not null,
  stock_after          integer not null,
  unit_cost            numeric(14,2) check (unit_cost is null or unit_cost >= 0),
  supplier             text,
  notes                text,
  transaction_id       uuid references public.transactions (id),
  reversal_of          uuid references public.stock_movements (id),
  created_by           uuid references public.profiles (id),
  created_at           timestamptz not null default now()
);
create index stock_movements_product_date_idx on public.stock_movements (product_id, created_at desc);
create index stock_movements_date_idx on public.stock_movements (created_at desc);
create index stock_movements_transaction_idx on public.stock_movements (transaction_id);
create index stock_movements_type_idx on public.stock_movements (movement_type, created_at desc);
-- Satu pergerakan hanya boleh dibalik satu kali
create unique index stock_movements_reversal_of_key on public.stock_movements (reversal_of) where reversal_of is not null;

-- ---------- transaction_counters (nomor transaksi per bulan) ----------
create table public.transaction_counters (
  period     text primary key,         -- format YYYYMM
  last_value integer not null default 0
);

-- ---------- audit_logs (append-only) ----------
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  user_id     uuid,
  user_email  text,
  action      text not null,
  entity_type text not null,
  entity_id   text,
  details     jsonb,
  created_at  timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_user_idx on public.audit_logs (user_id, created_at desc);


-- ---------------------------------------------------------------------
-- 20260101000002_security_triggers.sql
-- ---------------------------------------------------------------------
-- =====================================================================
-- ATK Management System — Migrasi 2: Helper peran, trigger, audit
-- =====================================================================

-- ---------- Helper peran (dipakai oleh RLS & fungsi RPC) ----------
create or replace function public.current_role_code()
returns text
language sql stable security definer
set search_path = public
as $$
  select role_code from public.profiles
  where id = (select auth.uid()) and is_active
$$;

create or replace function public.is_active_user()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select public.current_role_code() is not null
$$;

create or replace function public.is_super_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select coalesce(public.current_role_code() = 'super_admin', false)
$$;

create or replace function public.can_manage()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select coalesce(public.current_role_code() in ('super_admin', 'admin_atk'), false)
$$;

-- ---------- updated_at otomatis ----------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger trg_profiles_updated_at     before update on public.profiles      for each row execute function public.set_updated_at();
create trigger trg_departments_updated_at  before update on public.departments   for each row execute function public.set_updated_at();
create trigger trg_categories_updated_at   before update on public.categories    for each row execute function public.set_updated_at();
create trigger trg_employees_updated_at    before update on public.employees     for each row execute function public.set_updated_at();
create trigger trg_products_updated_at     before update on public.products      for each row execute function public.set_updated_at();
create trigger trg_product_units_updated_at before update on public.product_units for each row execute function public.set_updated_at();

-- ---------- Profil otomatis saat pengguna dibuat ----------
-- Pengguna pertama menjadi Super Admin; selanjutnya 'viewer'.
-- Peran TIDAK diambil dari metadata (metadata dapat dimanipulasi pengguna).
-- Matikan pendaftaran publik di Supabase (Authentication > Providers > Email > nonaktifkan "Allow new users to sign up")
-- dan buat pengguna melalui Server Action memakai service role.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role_code)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    case when exists (select 1 from public.profiles) then 'viewer' else 'super_admin' end
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Penjaga profil: cegah eskalasi peran ----------
create or replace function public.guard_profile_update()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  -- auth.uid() null = service role / migrasi (diizinkan)
  if (select auth.uid()) is not null and not public.is_super_admin() then
    if new.role_code is distinct from old.role_code
       or new.is_active is distinct from old.is_active
       or new.email is distinct from old.email
       or new.id is distinct from old.id then
      raise exception 'Anda tidak berwenang mengubah peran, email, atau status pengguna.' using errcode = '42501';
    end if;
  end if;

  -- Selalu sisakan minimal satu Super Admin aktif
  if old.role_code = 'super_admin' and old.is_active
     and (new.role_code <> 'super_admin' or not new.is_active)
     and not exists (
       select 1 from public.profiles
       where role_code = 'super_admin' and is_active and id <> old.id
     ) then
    raise exception 'Minimal harus ada satu Super Admin aktif.' using errcode = 'P0001';
  end if;

  return new;
end $$;

create trigger trg_profiles_guard
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ---------- Penjaga stok produk ----------
-- current_stock hanya boleh berubah lewat fungsi RPC (yang menyalakan flag app.stock_rpc).
-- allow_negative_stock hanya boleh diubah Super Admin.
create or replace function public.guard_product_changes()
returns trigger
language plpgsql
as $$
declare
  v_flag text := coalesce(current_setting('app.stock_rpc', true), '');
begin
  if v_flag <> 'on' then
    if tg_op = 'INSERT' and new.current_stock <> 0 then
      raise exception 'Stok awal hanya dapat dicatat melalui pergerakan stok.' using errcode = '42501';
    elsif tg_op = 'UPDATE' and new.current_stock is distinct from old.current_stock then
      raise exception 'Stok tidak dapat diubah langsung. Gunakan stok masuk, pengambilan, atau penyesuaian.' using errcode = '42501';
    end if;
  end if;

  if (select auth.uid()) is not null and not public.is_super_admin() then
    if (tg_op = 'INSERT' and new.allow_negative_stock)
       or (tg_op = 'UPDATE' and new.allow_negative_stock is distinct from old.allow_negative_stock) then
      raise exception 'Hanya Super Admin yang dapat mengizinkan stok negatif.' using errcode = '42501';
    end if;
  end if;

  return new;
end $$;

create trigger trg_products_guard
  before insert or update on public.products
  for each row execute function public.guard_product_changes();

-- ---------- Penjaga transaksi ----------
create or replace function public.guard_transaction_update()
returns trigger
language plpgsql
as $$
begin
  if coalesce(current_setting('app.stock_rpc', true), '') <> 'on' then
    raise exception 'Transaksi hanya dapat diubah melalui proses resmi (pembatalan).' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger trg_transactions_guard
  before update on public.transactions
  for each row execute function public.guard_transaction_update();

-- ---------- Data permanen: larang UPDATE/DELETE ----------
create or replace function public.prevent_modification()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Data pada tabel % bersifat permanen dan tidak dapat diubah atau dihapus.', tg_table_name
    using errcode = '42501';
end $$;

create trigger trg_stock_movements_immutable
  before update or delete on public.stock_movements
  for each row execute function public.prevent_modification();
create trigger trg_transaction_details_immutable
  before update or delete on public.transaction_details
  for each row execute function public.prevent_modification();
create trigger trg_audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function public.prevent_modification();

-- ---------- Data master & transaksi: larang DELETE (gunakan arsip/nonaktif) ----------
create or replace function public.prevent_delete()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Data % tidak boleh dihapus permanen. Gunakan arsip atau nonaktifkan.', tg_table_name
    using errcode = '42501';
end $$;

create trigger trg_products_no_delete       before delete on public.products       for each row execute function public.prevent_delete();
create trigger trg_product_units_no_delete  before delete on public.product_units  for each row execute function public.prevent_delete();
create trigger trg_employees_no_delete      before delete on public.employees      for each row execute function public.prevent_delete();
create trigger trg_departments_no_delete    before delete on public.departments    for each row execute function public.prevent_delete();
create trigger trg_categories_no_delete     before delete on public.categories     for each row execute function public.prevent_delete();
create trigger trg_transactions_no_delete   before delete on public.transactions   for each row execute function public.prevent_delete();

-- ---------- Audit ----------
-- Fungsi internal: tidak boleh dipanggil langsung oleh klien (lihat revoke di migrasi 4).
create or replace function public.log_audit(
  p_action text, p_entity_type text, p_entity_id text, p_details jsonb default null
)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.audit_logs (user_id, user_email, action, entity_type, entity_id, details)
  values (
    (select auth.uid()),
    (select email from public.profiles where id = (select auth.uid())),
    p_action, p_entity_type, p_entity_id, p_details
  );
end $$;

-- Audit otomatis perubahan data master
create or replace function public.audit_row_change()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_old jsonb;
  v_new jsonb;
begin
  if tg_op = 'INSERT' then
    perform public.log_audit('create', tg_table_name, to_jsonb(new) ->> 'id',
                             jsonb_build_object('new', to_jsonb(new)));
  elsif tg_op = 'UPDATE' then
    -- Perubahan stok murni dicatat lewat stock_movements, bukan audit baris
    v_old := to_jsonb(old) - 'updated_at' - 'current_stock';
    v_new := to_jsonb(new) - 'updated_at' - 'current_stock';
    if v_old is distinct from v_new then
      perform public.log_audit('update', tg_table_name, to_jsonb(new) ->> 'id',
                               jsonb_build_object('old', v_old, 'new', v_new));
    end if;
  end if;
  return null;
end $$;

create trigger trg_audit_profiles      after insert or update on public.profiles      for each row execute function public.audit_row_change();
create trigger trg_audit_products      after insert or update on public.products      for each row execute function public.audit_row_change();
create trigger trg_audit_product_units after insert or update on public.product_units for each row execute function public.audit_row_change();
create trigger trg_audit_categories    after insert or update on public.categories    for each row execute function public.audit_row_change();
create trigger trg_audit_departments   after insert or update on public.departments   for each row execute function public.audit_row_change();
create trigger trg_audit_employees     after insert or update on public.employees     for each row execute function public.audit_row_change();

-- Audit login: Supabase memperbarui last_sign_in_at setiap login berhasil
create or replace function public.audit_login()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.last_sign_in_at is distinct from old.last_sign_in_at then
    insert into public.audit_logs (user_id, user_email, action, entity_type, entity_id, details)
    values (new.id, new.email, 'login', 'auth', new.id::text, '{}'::jsonb);
  end if;
  return new;
end $$;

create trigger on_auth_user_login
  after update of last_sign_in_at on auth.users
  for each row execute function public.audit_login();


-- ---------------------------------------------------------------------
-- 20260101000003_rpc_functions.sql
-- ---------------------------------------------------------------------
-- =====================================================================
-- ATK Management System — Migrasi 3: Fungsi RPC (atomik)
-- =====================================================================
-- Semua operasi stok berjalan dalam satu transaksi PostgreSQL.
-- Baris produk dikunci (SELECT ... FOR UPDATE, urut berdasarkan id)
-- sehingga transaksi bersamaan tidak menyebabkan stok tidak konsisten
-- maupun deadlock.
-- =====================================================================

-- ---------- Nomor transaksi (internal) ----------
create or replace function public.fn_next_transaction_no(p_date date)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  v_period text := to_char(p_date, 'YYYYMM');
  v_n      integer;
begin
  insert into public.transaction_counters (period, last_value)
  values (v_period, 1)
  on conflict (period) do update set last_value = public.transaction_counters.last_value + 1
  returning last_value into v_n;

  return 'WD-' || v_period || '-' || lpad(v_n::text, 4, '0');
end $$;

-- ---------- Buat produk + satuan secara atomik ----------
-- p_alt_units: [{"unit_name":"Pack","conversion_qty":12,"price":30000}, ...]
-- SECURITY INVOKER: RLS tetap berlaku (hanya Super Admin / Admin ATK).
create or replace function public.fn_create_product(
  p_sku         text,
  p_name        text,
  p_category_id uuid,
  p_description text,
  p_base_unit   text,
  p_base_price  numeric,
  p_min_stock   integer default 0,
  p_alt_units   jsonb   default '[]'::jsonb
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_id  uuid;
  v_alt jsonb;
begin
  if not public.can_manage() then
    raise exception 'Anda tidak memiliki izin untuk menambah produk.' using errcode = '42501';
  end if;

  insert into public.products (sku, name, category_id, description, min_stock, created_by)
  values (btrim(p_sku), btrim(p_name), p_category_id, nullif(btrim(coalesce(p_description, '')), ''),
          coalesce(p_min_stock, 0), auth.uid())
  returning id into v_id;

  insert into public.product_units (product_id, unit_name, conversion_qty, price, is_base)
  values (v_id, btrim(p_base_unit), 1, p_base_price, true);

  for v_alt in select value from jsonb_array_elements(coalesce(p_alt_units, '[]'::jsonb))
  loop
    insert into public.product_units (product_id, unit_name, conversion_qty, price, is_base)
    values (v_id, btrim(v_alt ->> 'unit_name'),
            (v_alt ->> 'conversion_qty')::integer,
            (v_alt ->> 'price')::numeric, false);
  end loop;

  return v_id;
exception
  when unique_violation then
    raise exception 'SKU atau nama satuan sudah digunakan.' using errcode = '23505';
end $$;

-- ---------- Cari atau buat karyawan (anti duplikat) ----------
create or replace function public.fn_upsert_employee(
  p_full_name     text,
  p_department_id uuid default null
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_clean   text := regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
  v_norm    text := lower(v_clean);
  v_id      uuid;
  v_created boolean := false;
begin
  if not public.can_manage() then
    raise exception 'Anda tidak memiliki izin untuk mengelola karyawan.' using errcode = '42501';
  end if;
  if v_clean = '' then
    raise exception 'Nama karyawan wajib diisi.' using errcode = 'P0001';
  end if;

  select id into v_id from public.employees where name_normalized = v_norm;

  if v_id is null then
    if p_department_id is null then
      raise exception 'Departemen wajib dipilih untuk karyawan baru.' using errcode = 'P0001';
    end if;

    insert into public.employees (full_name, department_id)
    values (v_clean, p_department_id)
    on conflict (name_normalized) do nothing
    returning id into v_id;

    if v_id is null then
      -- Kalah balapan dengan sesi lain: ambil yang sudah ada
      select id into v_id from public.employees where name_normalized = v_norm;
    else
      v_created := true;
    end if;
  end if;

  return jsonb_build_object('id', v_id, 'created', v_created);
end $$;

-- ---------- Stok masuk ----------
create or replace function public.fn_record_stock_in(
  p_product_id uuid,
  p_unit_id    uuid,
  p_quantity   integer,
  p_reason     text    default 'pembelian',
  p_supplier   text    default null,
  p_unit_cost  numeric default null,
  p_notes      text    default null
)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_product  public.products%rowtype;
  v_unit     public.product_units%rowtype;
  v_qty_base bigint;
  v_after    bigint;
  v_mov_id   uuid;
begin
  if not public.can_manage() then
    raise exception 'Anda tidak memiliki izin untuk mencatat stok masuk.' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > 1000000 then
    raise exception 'Jumlah harus antara 1 dan 1.000.000.' using errcode = 'P0001';
  end if;
  if p_reason not in ('pembelian', 'tambahan', 'pengiriman_supplier', 'lainnya') then
    raise exception 'Alasan stok masuk tidak valid.' using errcode = 'P0001';
  end if;

  select * into v_product from public.products where id = p_product_id for update;
  if not found then
    raise exception 'Produk tidak ditemukan.' using errcode = 'P0001';
  end if;
  if v_product.status <> 'active' then
    raise exception 'Produk "%" sudah diarsipkan.', v_product.name using errcode = 'P0001';
  end if;

  select * into v_unit from public.product_units
  where id = p_unit_id and product_id = p_product_id and is_active;
  if not found then
    raise exception 'Satuan tidak valid untuk produk "%".', v_product.name using errcode = 'P0001';
  end if;

  v_qty_base := p_quantity::bigint * v_unit.conversion_qty;
  v_after    := v_product.current_stock + v_qty_base;
  if v_after > 2000000000 then
    raise exception 'Jumlah stok melebihi batas yang diizinkan.' using errcode = 'P0001';
  end if;

  perform set_config('app.stock_rpc', 'on', true);

  update public.products set current_stock = v_after where id = p_product_id;

  insert into public.stock_movements (
    product_id, movement_type, reason, quantity_base,
    input_quantity, input_unit_name, input_conversion_qty,
    stock_before, stock_after, unit_cost, supplier, notes, created_by
  ) values (
    p_product_id, 'in', p_reason, v_qty_base,
    p_quantity, v_unit.unit_name, v_unit.conversion_qty,
    v_product.current_stock, v_after, p_unit_cost, nullif(btrim(coalesce(p_supplier, '')), ''),
    nullif(btrim(coalesce(p_notes, '')), ''), auth.uid()
  ) returning id into v_mov_id;

  perform public.log_audit('stock.in', 'products', p_product_id::text, jsonb_build_object(
    'product', v_product.name, 'quantity', p_quantity, 'unit', v_unit.unit_name,
    'quantity_base', v_qty_base, 'reason', p_reason));

  perform set_config('app.stock_rpc', 'off', true);

  return jsonb_build_object('movement_id', v_mov_id,
                            'stock_before', v_product.current_stock, 'stock_after', v_after);
end $$;

-- ---------- Penyesuaian stok (koreksi, rusak, hilang, opname) — Super Admin ----------
-- Isi SALAH SATU: p_delta (selisih, satuan dasar) atau p_target_stock (hasil hitung fisik).
create or replace function public.fn_adjust_stock(
  p_product_id   uuid,
  p_reason       text,
  p_notes        text,
  p_delta        integer default null,
  p_target_stock integer default null
)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_product public.products%rowtype;
  v_delta   bigint;
  v_after   bigint;
  v_mov_id  uuid;
begin
  if not public.is_super_admin() then
    raise exception 'Hanya Super Admin yang dapat melakukan penyesuaian stok.' using errcode = '42501';
  end if;
  if p_reason not in ('koreksi', 'rusak', 'hilang', 'opname') then
    raise exception 'Alasan penyesuaian tidak valid.' using errcode = 'P0001';
  end if;
  if length(btrim(coalesce(p_notes, ''))) < 5 then
    raise exception 'Catatan penyesuaian wajib diisi (minimal 5 karakter).' using errcode = 'P0001';
  end if;
  if (p_delta is null) = (p_target_stock is null) then
    raise exception 'Isi salah satu: selisih stok atau stok hasil hitung fisik.' using errcode = 'P0001';
  end if;

  select * into v_product from public.products where id = p_product_id for update;
  if not found then
    raise exception 'Produk tidak ditemukan.' using errcode = 'P0001';
  end if;

  v_delta := coalesce(p_delta, p_target_stock - v_product.current_stock);
  v_after := v_product.current_stock + v_delta;

  if v_delta = 0 then
    raise exception 'Tidak ada perubahan stok.' using errcode = 'P0001';
  end if;
  if v_after < 0 and not v_product.allow_negative_stock then
    raise exception 'Penyesuaian membuat stok "%" menjadi negatif.', v_product.name using errcode = 'P0001';
  end if;
  if abs(v_delta) > 2000000000 or v_after > 2000000000 then
    raise exception 'Jumlah melebihi batas yang diizinkan.' using errcode = 'P0001';
  end if;

  perform set_config('app.stock_rpc', 'on', true);

  update public.products set current_stock = v_after where id = p_product_id;

  insert into public.stock_movements (
    product_id, movement_type, reason, quantity_base,
    stock_before, stock_after, notes, created_by
  ) values (
    p_product_id, 'adjustment', p_reason, v_delta,
    v_product.current_stock, v_after, btrim(p_notes), auth.uid()
  ) returning id into v_mov_id;

  perform public.log_audit('stock.adjust', 'products', p_product_id::text, jsonb_build_object(
    'product', v_product.name, 'delta', v_delta, 'reason', p_reason, 'notes', btrim(p_notes)));

  perform set_config('app.stock_rpc', 'off', true);

  return jsonb_build_object('movement_id', v_mov_id,
                            'stock_before', v_product.current_stock, 'stock_after', v_after);
end $$;

-- ---------- Transaksi pengambilan karyawan ----------
-- p_items: [{"product_id":"...","unit_id":"...","quantity":2}, ...]
-- p_idempotency_key: UUID dibuat klien SEKALI per form; submit ulang mengembalikan transaksi yang sama.
create or replace function public.fn_create_withdrawal(
  p_idempotency_key uuid,
  p_employee_id     uuid,
  p_items           jsonb,
  p_transaction_date date default null,
  p_department_id   uuid default null,
  p_notes           text default null
)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_existing  public.transactions%rowtype;
  v_emp       public.employees%rowtype;
  v_dept      public.departments%rowtype;
  v_date      date := coalesce(p_transaction_date, (now() at time zone 'Asia/Jakarta')::date);
  v_tx_id     uuid;
  v_tx_no     text;
  v_item      record;
  v_product   public.products%rowtype;
  v_unit      public.product_units%rowtype;
  v_base_unit text;
  v_qty_base  bigint;
  v_after     bigint;
  v_subtotal  numeric(14,2);
  v_total     numeric(14,2) := 0;
  v_line      integer := 0;
begin
  if not public.can_manage() then
    raise exception 'Anda tidak memiliki izin untuk mencatat pengambilan.' using errcode = '42501';
  end if;
  if p_idempotency_key is null then
    raise exception 'Kunci idempotensi wajib diisi.' using errcode = 'P0001';
  end if;

  -- Submit ganda: kembalikan transaksi yang sudah ada
  select * into v_existing from public.transactions where idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('transaction_id', v_existing.id, 'transaction_no', v_existing.transaction_no,
                              'total_amount', v_existing.total_amount, 'duplicate', true);
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Tambahkan minimal satu produk.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) > 100 then
    raise exception 'Maksimal 100 baris produk per transaksi.' using errcode = 'P0001';
  end if;

  select * into v_emp from public.employees where id = p_employee_id;
  if not found then
    raise exception 'Karyawan tidak ditemukan.' using errcode = 'P0001';
  end if;
  if v_emp.status <> 'active' then
    raise exception 'Karyawan "%" berstatus nonaktif.', v_emp.full_name using errcode = 'P0001';
  end if;

  select * into v_dept from public.departments
  where id = coalesce(p_department_id, v_emp.department_id);
  if not found or not v_dept.is_active then
    raise exception 'Departemen tidak valid atau nonaktif.' using errcode = 'P0001';
  end if;

  -- Kunci semua produk terlebih dahulu dengan urutan tetap (cegah deadlock)
  perform 1 from public.products
  where id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e)
  order by id
  for update;

  perform set_config('app.stock_rpc', 'on', true);

  -- Header transaksi. Blok EXCEPTION menangani submit ganda yang bersamaan
  -- (nomor urut ikut di-rollback sehingga tidak ada lubang penomoran).
  begin
    v_tx_no := public.fn_next_transaction_no(v_date);

    insert into public.transactions (
      transaction_no, transaction_date, employee_id, department_id,
      employee_name, department_name, notes, idempotency_key, created_by
    ) values (
      v_tx_no, v_date, v_emp.id, v_dept.id,
      v_emp.full_name, v_dept.name, nullif(btrim(coalesce(p_notes, '')), ''), p_idempotency_key, auth.uid()
    ) returning id into v_tx_id;
  exception
    when unique_violation then
      select * into v_existing from public.transactions where idempotency_key = p_idempotency_key;
      if found then
        perform set_config('app.stock_rpc', 'off', true);
        return jsonb_build_object('transaction_id', v_existing.id, 'transaction_no', v_existing.transaction_no,
                                  'total_amount', v_existing.total_amount, 'duplicate', true);
      end if;
      raise;
  end;

  for v_item in
    select t.ord,
           (t.e ->> 'product_id')::uuid as product_id,
           (t.e ->> 'unit_id')::uuid    as unit_id,
           (t.e ->> 'quantity')::integer as quantity
    from jsonb_array_elements(p_items) with ordinality as t(e, ord)
    order by t.ord
  loop
    if v_item.quantity is null or v_item.quantity <= 0 or v_item.quantity > 1000000 then
      raise exception 'Jumlah pada baris % harus antara 1 dan 1.000.000.', v_item.ord using errcode = 'P0001';
    end if;

    select * into v_product from public.products where id = v_item.product_id;
    if not found then
      raise exception 'Produk pada baris % tidak ditemukan.', v_item.ord using errcode = 'P0001';
    end if;
    if v_product.status <> 'active' then
      raise exception 'Produk "%" sudah diarsipkan.', v_product.name using errcode = 'P0001';
    end if;

    select * into v_unit from public.product_units
    where id = v_item.unit_id and product_id = v_product.id and is_active;
    if not found then
      raise exception 'Satuan pada baris % tidak valid untuk produk "%".', v_item.ord, v_product.name
        using errcode = 'P0001';
    end if;

    v_qty_base := v_item.quantity::bigint * v_unit.conversion_qty;
    v_after    := v_product.current_stock - v_qty_base;  -- baris produk sudah terkunci & terbarui

    if v_after < 0 and not v_product.allow_negative_stock then
      select unit_name into v_base_unit from public.product_units
      where product_id = v_product.id and is_base;
      raise exception 'Stok "%" tidak cukup. Tersedia: % %, diminta: % %.',
        v_product.name, v_product.current_stock, v_base_unit, v_qty_base, v_base_unit
        using errcode = 'P0001';
    end if;

    v_subtotal := round(v_item.quantity * v_unit.price, 2);
    v_total    := v_total + v_subtotal;
    v_line     := v_line + 1;

    update public.products set current_stock = v_after where id = v_product.id;

    insert into public.stock_movements (
      product_id, movement_type, reason, quantity_base,
      input_quantity, input_unit_name, input_conversion_qty,
      stock_before, stock_after, transaction_id, created_by
    ) values (
      v_product.id, 'out', 'pengambilan_karyawan', -v_qty_base,
      v_item.quantity, v_unit.unit_name, v_unit.conversion_qty,
      v_product.current_stock, v_after, v_tx_id, auth.uid()
    );

    insert into public.transaction_details (
      transaction_id, line_no, product_id, unit_id, product_sku, product_name, unit_name,
      conversion_qty, quantity, quantity_base, unit_price, subtotal
    ) values (
      v_tx_id, v_line, v_product.id, v_unit.id, v_product.sku, v_product.name, v_unit.unit_name,
      v_unit.conversion_qty, v_item.quantity, v_qty_base, v_unit.price, v_subtotal
    );
  end loop;

  update public.transactions set total_amount = v_total where id = v_tx_id;

  perform public.log_audit('withdrawal.create', 'transactions', v_tx_id::text, jsonb_build_object(
    'transaction_no', v_tx_no, 'employee', v_emp.full_name, 'department', v_dept.name,
    'lines', v_line, 'total', v_total));

  perform set_config('app.stock_rpc', 'off', true);

  return jsonb_build_object('transaction_id', v_tx_id, 'transaction_no', v_tx_no,
                            'total_amount', v_total, 'duplicate', false);
end $$;

-- ---------- Pembatalan (reversal) transaksi — Super Admin ----------
-- Tidak menghapus apa pun: stok dikembalikan lewat pergerakan 'reversal' baru,
-- transaksi ditandai 'reversed' beserta alasan dan pelakunya.
create or replace function public.fn_reverse_transaction(
  p_transaction_id uuid,
  p_reason         text
)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_tx      public.transactions%rowtype;
  v_mov     public.stock_movements%rowtype;
  v_product public.products%rowtype;
  v_after   bigint;
  v_count   integer := 0;
begin
  if not public.is_super_admin() then
    raise exception 'Hanya Super Admin yang dapat membatalkan transaksi.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Alasan pembatalan wajib diisi (minimal 5 karakter).' using errcode = 'P0001';
  end if;

  select * into v_tx from public.transactions where id = p_transaction_id for update;
  if not found then
    raise exception 'Transaksi tidak ditemukan.' using errcode = 'P0001';
  end if;
  if v_tx.status = 'reversed' then
    raise exception 'Transaksi % sudah dibatalkan.', v_tx.transaction_no using errcode = 'P0001';
  end if;

  perform 1 from public.products
  where id in (select product_id from public.stock_movements
               where transaction_id = p_transaction_id and movement_type = 'out')
  order by id
  for update;

  perform set_config('app.stock_rpc', 'on', true);

  for v_mov in
    select * from public.stock_movements
    where transaction_id = p_transaction_id and movement_type = 'out'
    order by created_at, id
  loop
    select * into v_product from public.products where id = v_mov.product_id;
    v_after := v_product.current_stock - v_mov.quantity_base;  -- quantity_base negatif → stok bertambah

    update public.products set current_stock = v_after where id = v_product.id;

    insert into public.stock_movements (
      product_id, movement_type, reason, quantity_base,
      input_quantity, input_unit_name, input_conversion_qty,
      stock_before, stock_after, notes, transaction_id, reversal_of, created_by
    ) values (
      v_product.id, 'reversal', 'pembatalan_transaksi', -v_mov.quantity_base,
      v_mov.input_quantity, v_mov.input_unit_name, v_mov.input_conversion_qty,
      v_product.current_stock, v_after, btrim(p_reason), p_transaction_id, v_mov.id, auth.uid()
    );
    v_count := v_count + 1;
  end loop;

  update public.transactions
  set status = 'reversed', reversed_by = auth.uid(), reversed_at = now(), reversal_reason = btrim(p_reason)
  where id = p_transaction_id;

  perform public.log_audit('withdrawal.reverse', 'transactions', p_transaction_id::text, jsonb_build_object(
    'transaction_no', v_tx.transaction_no, 'reason', btrim(p_reason), 'lines_restored', v_count));

  perform set_config('app.stock_rpc', 'off', true);

  return jsonb_build_object('transaction_id', p_transaction_id, 'transaction_no', v_tx.transaction_no,
                            'status', 'reversed', 'lines_restored', v_count);
end $$;

-- ---------- Ringkasan riwayat karyawan (panel di form pengambilan) ----------
-- SECURITY INVOKER: mengikuti RLS. Transaksi yang dibatalkan tidak dihitung.
create or replace function public.fn_employee_history(
  p_employee_id uuid,
  p_limit       integer default 5
)
returns jsonb
language sql stable
set search_path = public
as $$
  select jsonb_build_object(
    'total_spent',
      coalesce((select sum(total_amount) from public.transactions
                where employee_id = p_employee_id and status = 'completed'), 0),
    'transaction_count',
      (select count(*) from public.transactions
       where employee_id = p_employee_id and status = 'completed'),
    'last_transaction_date',
      (select max(transaction_date) from public.transactions
       where employee_id = p_employee_id and status = 'completed'),
    'recent',
      coalesce((
        select jsonb_agg(to_jsonb(r) order by r.transaction_date desc, r.created_at desc)
        from (
          select tr.id, tr.transaction_no, tr.transaction_date, tr.total_amount, tr.created_at,
                 (select jsonb_agg(jsonb_build_object(
                           'product_name', d.product_name, 'quantity', d.quantity,
                           'unit_name', d.unit_name, 'unit_price', d.unit_price,
                           'subtotal', d.subtotal) order by d.line_no)
                  from public.transaction_details d where d.transaction_id = tr.id) as items
          from public.transactions tr
          where tr.employee_id = p_employee_id and tr.status = 'completed'
          order by tr.transaction_date desc, tr.created_at desc
          limit greatest(least(coalesce(p_limit, 5), 50), 1)
        ) r
      ), '[]'::jsonb)
  )
$$;

-- ---------- View ringkas produk (daftar produk, peringatan stok rendah) ----------
create or replace view public.v_products
with (security_invoker = true)
as
select
  p.id, p.sku, p.name, p.category_id, c.name as category_name, p.description,
  p.current_stock, p.min_stock, p.allow_negative_stock, p.status,
  bu.unit_name as base_unit, bu.price as base_price,
  (p.status = 'active' and p.current_stock <= p.min_stock) as is_low_stock,
  p.created_at, p.updated_at
from public.products p
left join public.categories c on c.id = p.category_id
left join public.product_units bu on bu.product_id = p.id and bu.is_base;


-- ---------------------------------------------------------------------
-- 20260101000004_rls_policies.sql
-- ---------------------------------------------------------------------
-- =====================================================================
-- ATK Management System — Migrasi 4: RLS, hak akses, Realtime
-- =====================================================================
-- Model:
--  * Semua pengguna aktif boleh MEMBACA data operasional.
--  * Master data: tulis hanya Super Admin / Admin ATK (tanpa DELETE).
--  * transactions, transaction_details, stock_movements: TIDAK ada policy tulis;
--    perubahan hanya lewat fungsi RPC (SECURITY DEFINER).
--  * audit_logs: baca hanya Super Admin; tulis hanya lewat fungsi internal.
-- =====================================================================

alter table public.roles                enable row level security;
alter table public.profiles             enable row level security;
alter table public.departments          enable row level security;
alter table public.categories           enable row level security;
alter table public.employees            enable row level security;
alter table public.products             enable row level security;
alter table public.product_units        enable row level security;
alter table public.transactions         enable row level security;
alter table public.transaction_details  enable row level security;
alter table public.stock_movements      enable row level security;
alter table public.transaction_counters enable row level security;
alter table public.audit_logs           enable row level security;

-- ---------- roles ----------
create policy roles_select on public.roles
  for select to authenticated using ((select public.is_active_user()));

-- ---------- profiles ----------
create policy profiles_select on public.profiles
  for select to authenticated using ((select public.is_active_user()) or id = (select auth.uid()));

-- Pengguna boleh ubah profil sendiri; Super Admin boleh ubah semua.
-- Perubahan peran/status/email dibatasi lagi oleh trigger guard_profile_update.
create policy profiles_update on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or (select public.is_super_admin()))
  with check (id = (select auth.uid()) or (select public.is_super_admin()));

-- ---------- Data master ----------
create policy departments_select on public.departments for select to authenticated using ((select public.is_active_user()));
create policy departments_insert on public.departments for insert to authenticated with check ((select public.can_manage()));
create policy departments_update on public.departments for update to authenticated using ((select public.can_manage())) with check ((select public.can_manage()));

create policy categories_select on public.categories for select to authenticated using ((select public.is_active_user()));
create policy categories_insert on public.categories for insert to authenticated with check ((select public.can_manage()));
create policy categories_update on public.categories for update to authenticated using ((select public.can_manage())) with check ((select public.can_manage()));

create policy employees_select on public.employees for select to authenticated using ((select public.is_active_user()));
create policy employees_insert on public.employees for insert to authenticated with check ((select public.can_manage()));
create policy employees_update on public.employees for update to authenticated using ((select public.can_manage())) with check ((select public.can_manage()));

create policy products_select on public.products for select to authenticated using ((select public.is_active_user()));
create policy products_insert on public.products for insert to authenticated with check ((select public.can_manage()));
create policy products_update on public.products for update to authenticated using ((select public.can_manage())) with check ((select public.can_manage()));

create policy product_units_select on public.product_units for select to authenticated using ((select public.is_active_user()));
create policy product_units_insert on public.product_units for insert to authenticated with check ((select public.can_manage()));
create policy product_units_update on public.product_units for update to authenticated using ((select public.can_manage())) with check ((select public.can_manage()));

-- ---------- Transaksi & stok: baca saja ----------
create policy transactions_select on public.transactions for select to authenticated using ((select public.is_active_user()));
create policy transaction_details_select on public.transaction_details for select to authenticated using ((select public.is_active_user()));
create policy stock_movements_select on public.stock_movements for select to authenticated using ((select public.is_active_user()));

-- ---------- Audit log: hanya Super Admin ----------
create policy audit_logs_select on public.audit_logs for select to authenticated using ((select public.is_super_admin()));

-- transaction_counters: tanpa policy (hanya fungsi internal yang menyentuhnya)

-- =====================================================================
-- Hak akses tingkat tabel (lapisan pertahanan tambahan di luar RLS)
-- =====================================================================
revoke all on all tables in schema public from anon;

revoke insert, update, delete, truncate on
  public.transactions, public.transaction_details, public.stock_movements,
  public.audit_logs, public.transaction_counters
from authenticated;

revoke delete, truncate on
  public.profiles, public.departments, public.categories, public.employees,
  public.products, public.product_units, public.roles
from authenticated;

revoke insert on public.profiles from authenticated;  -- profil dibuat oleh trigger
revoke insert, update, delete on public.roles from authenticated;

-- =====================================================================
-- Hak eksekusi fungsi
-- =====================================================================
-- Fungsi internal: tidak boleh dipanggil dari klien
revoke all on function public.log_audit(text, text, text, jsonb)  from public, anon, authenticated;
revoke all on function public.fn_next_transaction_no(date)        from public, anon, authenticated;

-- Helper peran (dibutuhkan saat RLS dievaluasi)
revoke all on function public.current_role_code() from public, anon;
revoke all on function public.is_active_user()    from public, anon;
revoke all on function public.is_super_admin()    from public, anon;
revoke all on function public.can_manage()        from public, anon;
grant execute on function public.current_role_code() to authenticated;
grant execute on function public.is_active_user()    to authenticated;
grant execute on function public.is_super_admin()    to authenticated;
grant execute on function public.can_manage()        to authenticated;

-- RPC aplikasi: hanya pengguna login (otorisasi peran diperiksa di dalam fungsi)
revoke all on function public.fn_create_product(text, text, uuid, text, text, numeric, integer, jsonb) from public, anon;
revoke all on function public.fn_upsert_employee(text, uuid)                                           from public, anon;
revoke all on function public.fn_record_stock_in(uuid, uuid, integer, text, text, numeric, text)       from public, anon;
revoke all on function public.fn_adjust_stock(uuid, text, text, integer, integer)                      from public, anon;
revoke all on function public.fn_create_withdrawal(uuid, uuid, jsonb, date, uuid, text)                from public, anon;
revoke all on function public.fn_reverse_transaction(uuid, text)                                       from public, anon;
revoke all on function public.fn_employee_history(uuid, integer)                                       from public, anon;

grant execute on function public.fn_create_product(text, text, uuid, text, text, numeric, integer, jsonb) to authenticated;
grant execute on function public.fn_upsert_employee(text, uuid)                                           to authenticated;
grant execute on function public.fn_record_stock_in(uuid, uuid, integer, text, text, numeric, text)       to authenticated;
grant execute on function public.fn_adjust_stock(uuid, text, text, integer, integer)                      to authenticated;
grant execute on function public.fn_create_withdrawal(uuid, uuid, jsonb, date, uuid, text)                to authenticated;
grant execute on function public.fn_reverse_transaction(uuid, text)                                       to authenticated;
grant execute on function public.fn_employee_history(uuid, integer)                                       to authenticated;

grant select on public.v_products to authenticated;

-- =====================================================================
-- Realtime (RLS tetap berlaku pada penerima)
-- =====================================================================
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.products, public.transactions, public.stock_movements;
  end if;
end $$;


-- ---------------------------------------------------------------------
-- 20260101000005_product_update.sql
-- ---------------------------------------------------------------------
-- =====================================================================
-- ATK Management System — Migrasi 5: Update produk + satuan (atomik)
-- =====================================================================
-- p_units: [{"id":"<uuid>|null","unit_name":"Pack","conversion_qty":12,"price":30000,"is_active":true}, ...]
--  * id terisi  -> ubah satuan yang ada (satuan dasar: konversi selalu 1 & selalu aktif)
--  * id kosong  -> tambah satuan alternatif baru
-- SECURITY INVOKER: RLS tetap berlaku. Perubahan harga TIDAK memengaruhi
-- transaksi lama karena transaction_details menyimpan snapshot harga.
-- p_allow_negative: kirim NULL untuk membiarkan nilai lama
-- (trigger memastikan hanya Super Admin yang dapat mengubahnya).
create or replace function public.fn_update_product(
  p_product_id     uuid,
  p_name           text,
  p_category_id    uuid,
  p_description    text,
  p_min_stock      integer,
  p_status         public.product_status,
  p_allow_negative boolean,
  p_units          jsonb
)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_unit jsonb;
  v_id   uuid;
begin
  if not public.can_manage() then
    raise exception 'Anda tidak memiliki izin untuk mengubah produk.' using errcode = '42501';
  end if;

  update public.products
  set name                 = btrim(p_name),
      category_id          = p_category_id,
      description          = nullif(btrim(coalesce(p_description, '')), ''),
      min_stock            = coalesce(p_min_stock, min_stock),
      status               = coalesce(p_status, status),
      allow_negative_stock = coalesce(p_allow_negative, allow_negative_stock)
  where id = p_product_id;

  if not found then
    raise exception 'Produk tidak ditemukan atau Anda tidak berwenang mengubahnya.' using errcode = 'P0001';
  end if;

  for v_unit in select value from jsonb_array_elements(coalesce(p_units, '[]'::jsonb))
  loop
    v_id := nullif(v_unit ->> 'id', '')::uuid;

    if v_id is null then
      insert into public.product_units (product_id, unit_name, conversion_qty, price, is_base)
      values (p_product_id, btrim(v_unit ->> 'unit_name'),
              (v_unit ->> 'conversion_qty')::integer, (v_unit ->> 'price')::numeric, false);
    else
      update public.product_units
      set unit_name      = btrim(v_unit ->> 'unit_name'),
          price          = (v_unit ->> 'price')::numeric,
          conversion_qty = case when is_base then 1 else (v_unit ->> 'conversion_qty')::integer end,
          is_active      = case when is_base then true else coalesce((v_unit ->> 'is_active')::boolean, true) end
      where id = v_id and product_id = p_product_id;

      if not found then
        raise exception 'Satuan produk tidak ditemukan.' using errcode = 'P0001';
      end if;
    end if;
  end loop;
exception
  when unique_violation then
    raise exception 'Nama satuan sudah digunakan pada produk ini.' using errcode = '23505';
end $$;

revoke all on function public.fn_update_product(uuid, text, uuid, text, integer, public.product_status, boolean, jsonb) from public, anon;
grant execute on function public.fn_update_product(uuid, text, uuid, text, integer, public.product_status, boolean, jsonb) to authenticated;


-- ---------------------------------------------------------------------
-- 20260101000006_reporting_functions.sql
-- ---------------------------------------------------------------------
-- =====================================================================
-- ATK Management System — Migrasi 6: Fungsi agregasi (dashboard & riwayat)
-- =====================================================================
-- Semua fungsi SECURITY INVOKER + STABLE: RLS tetap berlaku dan hasil
-- dihitung dari data transaksi nyata. Hanya transaksi berstatus
-- 'completed' yang dihitung sebagai pengeluaran (yang dibatalkan diabaikan).

create or replace function public.fn_dashboard_summary(p_from date, p_to date)
returns jsonb
language sql stable
set search_path = public
as $$
  select jsonb_build_object(
    'active_products',   (select count(*) from public.products where status = 'active'),
    'total_stock',       coalesce((select sum(current_stock) from public.products where status = 'active'), 0),
    'low_stock_count',   (select count(*) from public.products where status = 'active' and current_stock <= min_stock),
    'transaction_count', (select count(*) from public.transactions
                          where status = 'completed' and transaction_date between p_from and p_to),
    'total_expenditure', coalesce((select sum(total_amount) from public.transactions
                          where status = 'completed' and transaction_date between p_from and p_to), 0)
  )
$$;

-- Pengeluaran per bulan untuk N bulan terakhir (bulan tanpa transaksi tetap tampil bernilai 0)
create or replace function public.fn_monthly_expenditure(p_months integer default 12)
returns table (period text, total numeric, tx_count bigint)
language sql stable
set search_path = public
as $$
  with cur as (
    select date_trunc('month', (now() at time zone 'Asia/Jakarta'))::date as m
  ),
  months as (
    select (cur.m - make_interval(months => g))::date as m
    from cur, generate_series(0, greatest(least(coalesce(p_months, 12), 60), 1) - 1) as g
  )
  select to_char(months.m, 'YYYY-MM'),
         coalesce(sum(t.total_amount), 0)::numeric,
         count(t.id)
  from months
  left join public.transactions t
    on t.status = 'completed'
   and t.transaction_date >= months.m
   and t.transaction_date <  (months.m + interval '1 month')::date
  group by months.m
  order by months.m
$$;

create or replace function public.fn_department_stats(p_from date, p_to date)
returns table (department_id uuid, department_name text, tx_count bigint, total numeric)
language sql stable
set search_path = public
as $$
  select d.id, d.name, count(*), coalesce(sum(t.total_amount), 0)::numeric
  from public.transactions t
  join public.departments d on d.id = t.department_id
  where t.status = 'completed' and t.transaction_date between p_from and p_to
  group by d.id, d.name
  order by 4 desc, 2
$$;

-- Produk yang paling sering diambil (frekuensi transaksi, lalu jumlah)
create or replace function public.fn_top_products(p_from date, p_to date, p_limit integer default 10)
returns table (product_id uuid, product_name text, base_unit text, qty_base bigint, tx_count bigint, total numeric)
language sql stable
set search_path = public
as $$
  select d.product_id, p.name, coalesce(bu.unit_name, ''),
         sum(d.quantity_base)::bigint,
         count(distinct d.transaction_id),
         coalesce(sum(d.subtotal), 0)::numeric
  from public.transaction_details d
  join public.transactions t on t.id = d.transaction_id
  join public.products p on p.id = d.product_id
  left join public.product_units bu on bu.product_id = p.id and bu.is_base
  where t.status = 'completed' and t.transaction_date between p_from and p_to
  group by d.product_id, p.name, bu.unit_name
  order by count(distinct d.transaction_id) desc, sum(d.quantity_base) desc, p.name
  limit greatest(least(coalesce(p_limit, 10), 50), 1)
$$;

-- Ringkasan hasil filter Riwayat Transaksi (jumlah data & total pengeluaran)
-- Logika filter HARUS sama dengan query daftar di halaman /history.
create or replace function public.fn_history_summary(
  p_q          text default null,
  p_department uuid default null,
  p_product    uuid default null,
  p_from       date default null,
  p_to         date default null,
  p_status     text default null
)
returns jsonb
language sql stable
set search_path = public
as $$
  select jsonb_build_object(
    'count', count(*),
    'total', coalesce(sum(t.total_amount) filter (where t.status = 'completed'), 0)
  )
  from public.transactions t
  where (coalesce(p_q, '') = '' or position(lower(p_q) in lower(t.employee_name)) > 0)
    and (p_department is null or t.department_id = p_department)
    and (p_from is null or t.transaction_date >= p_from)
    and (p_to   is null or t.transaction_date <= p_to)
    and (p_status is null or t.status::text = p_status)
    and (p_product is null or exists (
          select 1 from public.transaction_details d
          where d.transaction_id = t.id and d.product_id = p_product))
$$;

revoke all on function public.fn_dashboard_summary(date, date)                                   from public, anon;
revoke all on function public.fn_monthly_expenditure(integer)                                    from public, anon;
revoke all on function public.fn_department_stats(date, date)                                    from public, anon;
revoke all on function public.fn_top_products(date, date, integer)                               from public, anon;
revoke all on function public.fn_history_summary(text, uuid, uuid, date, date, text)             from public, anon;

grant execute on function public.fn_dashboard_summary(date, date)                                to authenticated;
grant execute on function public.fn_monthly_expenditure(integer)                                 to authenticated;
grant execute on function public.fn_department_stats(date, date)                                to authenticated;
grant execute on function public.fn_top_products(date, date, integer)                            to authenticated;
grant execute on function public.fn_history_summary(text, uuid, uuid, date, date, text)          to authenticated;


-- ---------------------------------------------------------------------
-- 20260101000007_settings_and_export_log.sql
-- ---------------------------------------------------------------------
-- =====================================================================
-- ATK Management System — Migrasi 7: Pengaturan aplikasi & log ekspor
-- =====================================================================

create table public.app_settings (
  key        text primary key,
  value      text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);

insert into public.app_settings (key, value) values ('company_name', 'Nama Perusahaan Anda')
on conflict do nothing;

create or replace function public.stamp_settings_update()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end $$;

create trigger trg_app_settings_stamp before update on public.app_settings
  for each row execute function public.stamp_settings_update();

create trigger trg_app_settings_no_delete before delete on public.app_settings
  for each row execute function public.prevent_delete();

-- Audit baris: tabel tanpa kolom id (app_settings) memakai kolom key sebagai ID entitas
create or replace function public.audit_row_change()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_old jsonb;
  v_new jsonb;
begin
  if tg_op = 'INSERT' then
    perform public.log_audit('create', tg_table_name,
                             coalesce(to_jsonb(new) ->> 'id', to_jsonb(new) ->> 'key'),
                             jsonb_build_object('new', to_jsonb(new)));
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old) - 'updated_at' - 'current_stock';
    v_new := to_jsonb(new) - 'updated_at' - 'current_stock';
    if v_old is distinct from v_new then
      perform public.log_audit('update', tg_table_name,
                               coalesce(to_jsonb(new) ->> 'id', to_jsonb(new) ->> 'key'),
                               jsonb_build_object('old', v_old, 'new', v_new));
    end if;
  end if;
  return null;
end $$;

create trigger trg_audit_app_settings after insert or update on public.app_settings
  for each row execute function public.audit_row_change();

alter table public.app_settings enable row level security;

create policy app_settings_select on public.app_settings
  for select to authenticated using ((select public.is_active_user()));
create policy app_settings_update on public.app_settings
  for update to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));

revoke all on public.app_settings from anon;
revoke insert, delete, truncate on public.app_settings from authenticated;

-- Catat ekspor laporan ke audit log (hanya Super Admin / Admin ATK)
create or replace function public.fn_log_report_export(p_report text, p_details jsonb default null)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.can_manage() then
    raise exception 'Anda tidak memiliki izin mengekspor laporan.' using errcode = '42501';
  end if;
  perform public.log_audit('report.export', 'reports', left(coalesce(p_report, ''), 50), p_details);
end $$;

revoke all on function public.fn_log_report_export(text, jsonb) from public, anon;
grant execute on function public.fn_log_report_export(text, jsonb) to authenticated;

