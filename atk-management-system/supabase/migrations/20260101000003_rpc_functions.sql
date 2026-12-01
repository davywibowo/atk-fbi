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
