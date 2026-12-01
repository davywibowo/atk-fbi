-- =====================================================================
-- ATK Management System — Migrasi 5: Update produk + satuan (atomik)
-- =====================================================================
-- p_units: [{"id":"<uuid>|null","unit_name":"Pack","conversion_qty":12,"price":30000,"is_active":true}, ...]
--  * id terisi  -> ubah satuan yang ada (satuan dasar: konversi selalu 1 & selalu aktif)
--  * id kosong  -> tambah satuan alternatif baru
-- SECURITY INVOKER: RLS tetap berlaku. Perubahan harga TIDAK memengaruhi
-- transaksi lama karena transaction_details menyimpan snapshot harga.
-- p_allow_negative: kirim NULL untuk membiarkan nilai lama
-- (trigger memastikan hanya Super Admin yang dapat mengubahnya).
create or replace function public.fn_update_product(
  p_product_id     uuid,
  p_name           text,
  p_category_id    uuid,
  p_description    text,
  p_min_stock      integer,
  p_status         public.product_status,
  p_allow_negative boolean,
  p_units          jsonb
)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_unit jsonb;
  v_id   uuid;
begin
  if not public.can_manage() then
    raise exception 'Anda tidak memiliki izin untuk mengubah produk.' using errcode = '42501';
  end if;

  update public.products
  set name                 = btrim(p_name),
      category_id          = p_category_id,
      description          = nullif(btrim(coalesce(p_description, '')), ''),
      min_stock            = coalesce(p_min_stock, min_stock),
      status               = coalesce(p_status, status),
      allow_negative_stock = coalesce(p_allow_negative, allow_negative_stock)
  where id = p_product_id;

  if not found then
    raise exception 'Produk tidak ditemukan atau Anda tidak berwenang mengubahnya.' using errcode = 'P0001';
  end if;

  for v_unit in select value from jsonb_array_elements(coalesce(p_units, '[]'::jsonb))
  loop
    v_id := nullif(v_unit ->> 'id', '')::uuid;

    if v_id is null then
      insert into public.product_units (product_id, unit_name, conversion_qty, price, is_base)
      values (p_product_id, btrim(v_unit ->> 'unit_name'),
              (v_unit ->> 'conversion_qty')::integer, (v_unit ->> 'price')::numeric, false);
    else
      update public.product_units
      set unit_name      = btrim(v_unit ->> 'unit_name'),
          price          = (v_unit ->> 'price')::numeric,
          conversion_qty = case when is_base then 1 else (v_unit ->> 'conversion_qty')::integer end,
          is_active      = case when is_base then true else coalesce((v_unit ->> 'is_active')::boolean, true) end
      where id = v_id and product_id = p_product_id;

      if not found then
        raise exception 'Satuan produk tidak ditemukan.' using errcode = 'P0001';
      end if;
    end if;
  end loop;
exception
  when unique_violation then
    raise exception 'Nama satuan sudah digunakan pada produk ini.' using errcode = '23505';
end $$;

revoke all on function public.fn_update_product(uuid, text, uuid, text, integer, public.product_status, boolean, jsonb) from public, anon;
grant execute on function public.fn_update_product(uuid, text, uuid, text, integer, public.product_status, boolean, jsonb) to authenticated;
