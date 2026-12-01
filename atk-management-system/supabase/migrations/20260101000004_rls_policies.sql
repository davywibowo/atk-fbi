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
