import { formatDate, formatDateTime, formatIDR, formatNumber } from "@/lib/format";
import type { Col } from "@/lib/reports";

// Format sel untuk tampilan layar (Excel memakai format angka asli)
export function formatCell(col: Col, v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === "") return "-";
  switch (col.type) {
    case "money":
      return formatIDR(v);
    case "int":
      return formatNumber(v);
    case "pct":
      return `${(Number(v) * 100).toFixed(1).replace(".", ",")}%`;
    case "date":
      return formatDate(String(v));
    case "datetime":
      return formatDateTime(String(v));
    default:
      return String(v);
  }
}

export const isNumericCol = (c: Col) => c.type === "int" || c.type === "money" || c.type === "pct";
