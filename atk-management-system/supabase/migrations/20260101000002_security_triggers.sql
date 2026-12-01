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
