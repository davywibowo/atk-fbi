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
