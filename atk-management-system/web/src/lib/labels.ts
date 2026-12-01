export const MOVEMENT_TYPE_LABEL: Record<string, string> = {
  in: "Masuk",
  out: "Keluar",
  adjustment: "Penyesuaian",
  reversal: "Pembatalan",
};

export const MOVEMENT_REASON_LABEL: Record<string, string> = {
  pembelian: "Pembelian",
  tambahan: "Stok tambahan",
  pengiriman_supplier: "Pengiriman supplier",
  lainnya: "Lainnya",
  pengambilan_karyawan: "Pengambilan karyawan",
  pembatalan_transaksi: "Pembatalan transaksi",
  koreksi: "Koreksi stok",
  rusak: "Barang rusak",
  hilang: "Barang hilang",
  opname: "Opname fisik",
  saldo_awal: "Saldo awal",
};

export const STOCK_IN_REASONS = ["pembelian", "tambahan", "pengiriman_supplier", "lainnya"] as const;
export const ADJUST_REASONS = ["koreksi", "rusak", "hilang", "opname"] as const;
