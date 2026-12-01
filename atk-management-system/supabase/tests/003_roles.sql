-- =====================================================================
-- Uji batas hak akses per peran (dijalankan di level database, bukan UI).
-- Prasyarat: migrasi 1–7 + seed. Bagian Viewer/Admin ATK dilewati bila
-- belum ada pengguna berperan tersebut (buat lewat menu Pengguna).
-- Semua perubahan di-ROLLBACK.
-- =====================================================================
begin;

do $$
declare
  v_viewer uuid;
  v_admin  uuid;
  v_p      uuid;
  v_pcs    uuid;
  v_stock  integer;
  v_failed boolean;
  n        integer;
  rc       integer;
begin
  select id into v_viewer from public.profiles where role_code = 'viewer'    and is_active limit 1;
  select id into v_admin  from public.profiles where role_code = 'admin_atk' and is_active limit 1;
  select id into v_p      from public.products where sku = 'ATK-001';
  select id into v_pcs    from public.product_units where product_id = v_p and is_base;

  -- ---------------- VIEWER ----------------
  if v_viewer is null then
    raise notice 'DILEWATI: belum ada pengguna Viewer';
  else
    perform set_config('request.jwt.claims', json_build_object('sub', v_viewer, 'role', 'authenticated')::text, true);
    set local role authenticated;

    v_failed := false;
    begin perform public.fn_record_stock_in(v_p, v_pcs, 1); exception when others then v_failed := true; end;
    assert v_failed, 'Viewer tidak boleh mencatat stok masuk';

    v_failed := false;
    begin perform public.fn_create_withdrawal(gen_random_uuid(), gen_random_uuid(), '[]'::jsonb); exception when others then v_failed := true; end;
    assert v_failed, 'Viewer tidak boleh mencatat pengambilan';

    select count(*) into n from public.audit_logs;
    assert n = 0, 'Viewer tidak boleh membaca audit log';

    update public.products set min_stock = 99 where id = v_p;
    get diagnostics rc = row_count;
    assert rc = 0, 'Viewer tidak boleh mengubah produk';

    update public.app_settings set value = 'x' where key = 'company_name';
    get diagnostics rc = row_count;
    assert rc = 0, 'Viewer tidak boleh mengubah pengaturan';

    select count(*) into n from public.products;
    assert n > 0, 'Viewer harus dapat membaca produk';

    reset role;
    raise notice 'Uji Viewer lulus';
  end if;

  -- ---------------- ADMIN ATK ----------------
  if v_admin is null then
    raise notice 'DILEWATI: belum ada pengguna Admin ATK';
  else
    perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    set local role authenticated;

    perform public.fn_record_stock_in(v_p, v_pcs, 1);          -- diizinkan
    select current_stock into v_stock from public.products where id = v_p;
    assert v_stock = 101, format('Stok setelah masuk harus 101, dapat %s', v_stock);

    v_failed := false;
    begin perform public.fn_adjust_stock(v_p, 'koreksi', 'uji hak akses', 1, null); exception when others then v_failed := true; end;
    assert v_failed, 'Admin ATK tidak boleh menyesuaikan stok';

    v_failed := false;
    begin perform public.fn_reverse_transaction(gen_random_uuid(), 'uji hak akses'); exception when others then v_failed := true; end;
    assert v_failed, 'Admin ATK tidak boleh membatalkan transaksi';

    v_failed := false;
    begin update public.profiles set role_code = 'super_admin' where id = v_admin; exception when others then v_failed := true; end;
    assert v_failed, 'Admin ATK tidak boleh menaikkan perannya sendiri';

    v_failed := false;
    begin update public.products set allow_negative_stock = true where id = v_p; exception when others then v_failed := true; end;
    assert v_failed, 'Admin ATK tidak boleh mengizinkan stok negatif';

    select count(*) into n from public.audit_logs;
    assert n = 0, 'Admin ATK tidak boleh membaca audit log';

    reset role;
    raise notice 'Uji Admin ATK lulus';
  end if;

  raise notice 'UJI PERAN SELESAI';
end $$;

rollback;
