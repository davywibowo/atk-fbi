-- =====================================================================
-- Uji alur stok: stok masuk, pengambilan (pack), idempotensi,
-- stok tidak cukup, pembatalan, dan pelindung data.
--
-- Prasyarat: migrasi + seed sudah dijalankan, dan ada minimal satu
-- Super Admin (pengguna pertama yang dibuat di Supabase Auth).
-- Semua perubahan di-ROLLBACK di akhir, jadi aman dijalankan berulang.
--
-- Jalankan:  psql "$DATABASE_URL" -f supabase/tests/001_stock_flow.sql
-- (atau tempel ke SQL Editor Supabase)
-- =====================================================================
begin;

-- Menyamar sebagai Super Admin (meniru JWT PostgREST)
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select id from public.profiles where role_code = 'super_admin' and is_active limit 1),
                    'role', 'authenticated')::text,
  true);
set local role authenticated;

do $$
declare
  v_p      uuid;
  v_pack   uuid;
  v_pcs    uuid;
  v_emp    uuid;
  v_key    uuid := gen_random_uuid();
  v_res    jsonb;
  v_res2   jsonb;
  v_stock  integer;
  v_failed boolean;
begin
  select id into v_p   from public.products where sku = 'ATK-001';          -- Pulpen Standard, saldo awal 100 pcs
  select id into v_pack from public.product_units where product_id = v_p and unit_name = 'Pack';
  select id into v_pcs  from public.product_units where product_id = v_p and is_base;
  select id into v_emp  from public.employees where full_name = 'Budi Santoso';

  select current_stock into v_stock from public.products where id = v_p;
  assert v_stock = 100, format('Saldo awal harus 100, didapat %s', v_stock);

  -- 1) Stok masuk 5 pack (1 pack = 12 pcs) -> 160
  perform public.fn_record_stock_in(v_p, v_pack, 5);
  select current_stock into v_stock from public.products where id = v_p;
  assert v_stock = 160, format('Setelah stok masuk harus 160, didapat %s', v_stock);

  -- 2) Pengambilan 2 pack -> 136, total Rp60.000
  v_res := public.fn_create_withdrawal(
    v_key, v_emp,
    jsonb_build_array(jsonb_build_object('product_id', v_p, 'unit_id', v_pack, 'quantity', 2)));
  select current_stock into v_stock from public.products where id = v_p;
  assert v_stock = 136, format('Setelah pengambilan harus 136, didapat %s', v_stock);
  assert (v_res ->> 'total_amount')::numeric = 60000, 'Total harus 60000';
  assert (v_res ->> 'duplicate')::boolean = false, 'Transaksi pertama bukan duplikat';

  -- 3) Submit ulang dengan kunci sama -> tidak memotong stok lagi
  v_res2 := public.fn_create_withdrawal(
    v_key, v_emp,
    jsonb_build_array(jsonb_build_object('product_id', v_p, 'unit_id', v_pack, 'quantity', 2)));
  select current_stock into v_stock from public.products where id = v_p;
  assert v_stock = 136, 'Submit ganda tidak boleh memotong stok lagi';
  assert (v_res2 ->> 'duplicate')::boolean = true, 'Submit ulang harus ditandai duplikat';
  assert v_res2 ->> 'transaction_id' = v_res ->> 'transaction_id', 'Harus mengembalikan transaksi yang sama';

  -- 4) Harga satuan pcs: 2 pcs x Rp3.000 = Rp6.000
  v_res2 := public.fn_create_withdrawal(
    gen_random_uuid(), v_emp,
    jsonb_build_array(jsonb_build_object('product_id', v_p, 'unit_id', v_pcs, 'quantity', 2)));
  assert (v_res2 ->> 'total_amount')::numeric = 6000, 'Total 2 pcs harus 6000';

  -- 5) Stok tidak cukup harus ditolak (dan tidak mengubah stok)
  v_failed := false;
  begin
    perform public.fn_create_withdrawal(
      gen_random_uuid(), v_emp,
      jsonb_build_array(jsonb_build_object('product_id', v_p, 'unit_id', v_pack, 'quantity', 999)));
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'Pengambilan melebihi stok harus ditolak';

  -- 6) Pembatalan mengembalikan stok dan menyimpan jejak
  select current_stock into v_stock from public.products where id = v_p;      -- 134 setelah langkah 4
  perform public.fn_reverse_transaction((v_res ->> 'transaction_id')::uuid, 'Uji pembatalan otomatis');
  assert (select current_stock from public.products where id = v_p) = v_stock + 24,
    'Pembatalan 2 pack harus mengembalikan 24 pcs';
  assert (select status from public.transactions where id = (v_res ->> 'transaction_id')::uuid) = 'reversed',
    'Status harus reversed';

  -- 7) Pembatalan ganda ditolak
  v_failed := false;
  begin
    perform public.fn_reverse_transaction((v_res ->> 'transaction_id')::uuid, 'Pembatalan kedua');
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'Transaksi tidak boleh dibatalkan dua kali';

  -- 8) Stok tidak boleh diubah langsung
  v_failed := false;
  begin
    update public.products set current_stock = 9999 where id = v_p;
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'UPDATE langsung pada stok harus ditolak';

  -- 9) Riwayat permanen: tidak bisa dihapus / diubah
  v_failed := false;
  begin
    delete from public.stock_movements where product_id = v_p;
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'DELETE pada stock_movements harus ditolak';

  v_failed := false;
  begin
    delete from public.transactions;
  exception when others then
    v_failed := true;
  end;
  assert v_failed, 'DELETE pada transactions harus ditolak';

  -- 10) Riwayat karyawan hanya menghitung transaksi yang tidak dibatalkan
  v_res := public.fn_employee_history(v_emp);
  assert (v_res ->> 'total_spent')::numeric = 6000, 'Total historis harus 6000 (transaksi batal tidak dihitung)';

  raise notice 'SEMUA UJI LULUS';
end $$;

rollback;
