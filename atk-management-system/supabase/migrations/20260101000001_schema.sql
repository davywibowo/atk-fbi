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
