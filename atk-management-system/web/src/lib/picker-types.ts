export type PickerUnit = { id: string; unit_name: string; conversion_qty: number; price: number };

export type PickerProduct = {
  id: string;
  sku: string;
  name: string;
  current_stock: number;
  base_unit: string;
  units: PickerUnit[]; // satuan aktif; satuan dasar selalu pertama
};
