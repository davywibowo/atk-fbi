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
