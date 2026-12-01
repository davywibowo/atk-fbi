const idr = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});
const num = new Intl.NumberFormat("id-ID");

export const formatIDR = (v: number | string | null | undefined) => idr.format(Number(v ?? 0));
export const formatNumber = (v: number | string | null | undefined) => num.format(Number(v ?? 0));

export function formatDate(v: string | Date | null | undefined) {
  if (!v) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(typeof v === "string" ? new Date(v) : v);
}

export function formatDateTime(v: string | Date | null | undefined) {
  if (!v) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(typeof v === "string" ? new Date(v) : v);
}
