"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { inputClass } from "@/components/ui";
import type { PickerProduct } from "@/lib/picker-types";

// Dropdown produk dengan filter teks (nama / SKU). Daftar berasal dari database, tidak hardcode.
export function ProductPicker({
  id,
  products,
  value,
  onChange,
}: {
  id?: string;
  products: PickerProduct[];
  value: string;
  onChange: (productId: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const f = filter.trim().toLowerCase();
  const matches = f
    ? products.filter((p) => p.name.toLowerCase().includes(f) || p.sku.toLowerCase().includes(f))
    : products;

  // Produk terpilih selalu tampil walau tidak cocok dengan filter
  const selected = products.find((p) => p.id === value);
  const shown = selected && !matches.some((p) => p.id === value) ? [selected, ...matches] : matches;

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Cari produk atau SKU..."
          className={`${inputClass} pl-9`}
          aria-label="Cari produk"
        />
      </div>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        size={Math.min(Math.max(shown.length, 2), 6)}
        className={inputClass}
      >
        {shown.length === 0 && <option disabled>Produk tidak ditemukan</option>}
        {shown.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} ({p.sku}) — stok {p.current_stock} {p.base_unit}
          </option>
        ))}
      </select>
    </div>
  );
}
