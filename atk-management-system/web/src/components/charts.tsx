"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatIDR, formatNumber } from "@/lib/format";

const compact = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });

function monthLabel(period: string) {
  const [y, m] = period.split("-").map(Number);
  return new Intl.DateTimeFormat("id-ID", { month: "short", year: "2-digit", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 1))
  );
}

// Pengeluaran per bulan
export function MonthlyChart({ data }: { data: { period: string; total: number; tx_count: number }[] }) {
  const rows = data.map((d) => ({ ...d, label: monthLabel(d.period) }));
  return (
    <div className="h-64 w-full" role="img" aria-label="Grafik pengeluaran ATK per bulan">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis tickFormatter={(v) => compact.format(Number(v))} tickLine={false} axisLine={false} fontSize={12} width={48} />
          <Tooltip
            cursor={{ fill: "#f1f5f9" }}
            formatter={(v) => [formatIDR(Number(v)), "Pengeluaran"]}
            labelFormatter={(l) => String(l)}
          />
          <Bar dataKey="total" fill="#10b981" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// Batang horizontal generik (departemen, produk)
export function HBarChart({
  data,
  format,
  color = "#10b981",
  unitLabel,
}: {
  data: { name: string; value: number }[];
  format: "idr" | "number";
  color?: string;
  unitLabel: string;
}) {
  const height = Math.max(160, data.length * 38 + 24);
  return (
    <div style={{ height }} className="w-full" role="img" aria-label={`Grafik ${unitLabel}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
          <XAxis
            type="number"
            tickFormatter={(v) => (format === "idr" ? compact.format(Number(v)) : formatNumber(Number(v)))}
            tickLine={false}
            axisLine={false}
            fontSize={12}
            allowDecimals={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={120}
            tickLine={false}
            axisLine={false}
            fontSize={12}
            tickFormatter={(v: string) => (v.length > 18 ? `${v.slice(0, 17)}…` : v)}
          />
          <Tooltip
            cursor={{ fill: "#f1f5f9" }}
            formatter={(v) => [format === "idr" ? formatIDR(Number(v)) : formatNumber(Number(v)), unitLabel]}
          />
          <Bar dataKey="value" fill={color} radius={[0, 4, 4, 0]} barSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
