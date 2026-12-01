-- =====================================================================
-- ATK Management System — Seed data PENGEMBANGAN
-- JANGAN dijalankan di produksi.
-- Aman dijalankan ulang (idempoten).
-- =====================================================================
begin;

-- Izinkan saldo awal stok untuk transaksi ini saja (dengan pergerakan stok tercatat)
select set_config('app.stock_rpc', 'on', true);

insert into public.departments (name) values
  ('Akuntansi'), ('Keuangan'), ('HRD'), ('Pemasaran'), ('Operasional'), ('IT')
on conflict do nothing;

insert into public.categories (name) values
  ('Alat Tulis'), ('Kertas'), ('Tinta & Toner'), ('Perekat & Pengikat'), ('Map & Arsip'), ('Lainnya')
on conflict do nothing;

insert into public.employees (employee_code, full_name, department_id)
select v.code, v.full_name, d.id
from (values
  ('EMP-001', 'Budi Santoso',  'Akuntansi'),
  ('EMP-002', 'Siti Rahmawati', 'Keuangan'),
  ('EMP-003', 'Andi Wijaya',   'HRD'),
  ('EMP-004', 'Dewi Lestari',  'Pemasaran'),
  ('EMP-005', 'Rudi Hartono',  'Operasional'),
  ('EMP-006', 'Maya Putri',    'IT')
) as v(code, full_name, dept)
join public.departments d on d.name = v.dept
on conflict do nothing;

do $$
declare
  r      record;
  v_pid  uuid;
begin
  for r in
    select * from (values
      -- sku,       nama,                  kategori,             sat.dasar, harga dasar, sat.alt, konversi, harga alt, saldo awal, min
      ('ATK-001', 'Pulpen Standard',     'Alat Tulis',         'Pcs',  3000::numeric,  'Pack',  12, 30000::numeric, 100, 24),
      ('ATK-002', 'Pensil 2B',           'Alat Tulis',         'Pcs',  2500,           'Pack',  12, 25000,           60, 24),
      ('ATK-003', 'Kertas A4 80gsm',     'Kertas',             'Rim',  52000,          'Dus',    5, 250000,          20,  5),
      ('ATK-004', 'Map Plastik',         'Map & Arsip',        'Pcs',  1500,           'Pack',  10, 14000,          150, 30),
      ('ATK-005', 'Amplop Coklat A4',    'Map & Arsip',        'Pcs',   700,           'Pack',     50, 32000,       200, 50),
      ('ATK-006', 'Tinta Printer Hitam', 'Tinta & Toner',      'Botol', 85000,         null,    null, null,           8,  3),
      ('ATK-007', 'Lakban Bening',       'Perekat & Pengikat', 'Roll', 9000,           'Pack',   6, 50000,           30, 10),
      ('ATK-008', 'Staples No.10',       'Perekat & Pengikat', 'Box',  4500,           'Pack',  10, 42000,           40, 10)
    ) as t(sku, name, category, base_unit, base_price, alt_unit, alt_conv, alt_price, opening, min_stock)
  loop
    continue when exists (select 1 from public.products where lower(sku) = lower(r.sku));

    insert into public.products (sku, name, category_id, min_stock, current_stock)
    values (r.sku, r.name, (select id from public.categories where name = r.category), r.min_stock, r.opening)
    returning id into v_pid;

    insert into public.product_units (product_id, unit_name, conversion_qty, price, is_base)
    values (v_pid, r.base_unit, 1, r.base_price, true);

    if r.alt_unit is not null then
      insert into public.product_units (product_id, unit_name, conversion_qty, price, is_base)
      values (v_pid, r.alt_unit, r.alt_conv, r.alt_price, false);
    end if;

    insert into public.stock_movements (
      product_id, movement_type, reason, quantity_base, stock_before, stock_after, notes
    ) values (
      v_pid, 'adjustment', 'saldo_awal', r.opening, 0, r.opening, 'Saldo awal (seed pengembangan)'
    );
  end loop;
end $$;

commit;
