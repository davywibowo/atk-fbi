-- Uji fungsi agregasi dashboard & riwayat. Di-ROLLBACK otomatis.
-- Prasyarat: migrasi 1–6 + seed + minimal satu Super Admin.
begin;

select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select id from public.profiles where role_code = 'super_admin' and is_active limit 1),
                    'role', 'authenticated')::text,
  true);
set local role authenticated;

do $$
declare
  v_today  date := (now() at time zone 'Asia/Jakarta')::date;
  v_p      uuid;
  v_pack   uuid;
  v_emp    uuid;
  v_dept   uuid;
  v_before jsonb;
  v_after  jsonb;
  v_h      jsonb;
  n        integer;
begin
  select id into v_p    from public.products where sku = 'ATK-001';
  select id into v_pack from public.product_units where product_id = v_p and unit_name = 'Pack';
  select id, department_id into v_emp, v_dept from public.employees where full_name = 'Budi Santoso';

  select count(*) into n from public.fn_monthly_expenditure(12);
  assert n = 12, format('fn_monthly_expenditure harus 12 baris, dapat %s', n);

  v_before := public.fn_dashboard_summary(v_today, v_today);

  perform public.fn_create_withdrawal(
    gen_random_uuid(), v_emp,
    jsonb_build_array(jsonb_build_object('product_id', v_p, 'unit_id', v_pack, 'quantity', 1)));

  v_after := public.fn_dashboard_summary(v_today, v_today);
  assert (v_after ->> 'total_expenditure')::numeric - (v_before ->> 'total_expenditure')::numeric = 30000,
    'Pengeluaran hari ini harus bertambah Rp30.000';
  assert (v_after ->> 'transaction_count')::int - (v_before ->> 'transaction_count')::int = 1,
    'Jumlah transaksi harus bertambah 1';

  assert exists (select 1 from public.fn_department_stats(v_today, v_today) where department_id = v_dept and total >= 30000),
    'Statistik departemen harus memuat transaksi baru';
  assert exists (select 1 from public.fn_top_products(v_today, v_today, 10) where product_id = v_p and tx_count >= 1),
    'Produk teratas harus memuat Pulpen Standard';

  v_h := public.fn_history_summary('budi', v_dept, v_p, v_today, v_today, 'completed');
  assert (v_h ->> 'count')::int >= 1 and (v_h ->> 'total')::numeric >= 30000, 'Ringkasan riwayat tidak sesuai';

  -- Transaksi dibatalkan tidak dihitung sebagai pengeluaran
  perform public.fn_reverse_transaction(
    (select id from public.transactions order by created_at desc limit 1), 'Uji pembatalan agregasi');
  v_after := public.fn_dashboard_summary(v_today, v_today);
  assert (v_after ->> 'total_expenditure')::numeric = (v_before ->> 'total_expenditure')::numeric,
    'Transaksi dibatalkan tidak boleh dihitung';

  raise notice 'SEMUA UJI AGREGASI LULUS';
end $$;

rollback;
