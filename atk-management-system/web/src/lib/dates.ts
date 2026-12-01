// Utilitas tanggal berbasis string YYYY-MM-DD (hari kalender WIB), bebas masalah zona waktu.

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const toStr = (d: Date) => d.toISOString().slice(0, 10);
const fromStr = (s: string) => new Date(`${s}T00:00:00Z`);

export const todayWib = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

// Menolak tanggal yang tidak ada, mis. 2026-02-31
export function isValidDate(s: string | undefined): s is string {
  return !!s && DATE_RE.test(s) && toStr(fromStr(s)) === s;
}

export const monthStart = (s: string) => `${s.slice(0, 8)}01`;

export function monthEnd(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return toStr(new Date(Date.UTC(y, m, 0)));
}

export function addDays(s: string, n: number): string {
  const d = fromStr(s);
  d.setUTCDate(d.getUTCDate() + n);
  return toStr(d);
}

export function addMonthsStart(s: string, n: number): string {
  const d = fromStr(monthStart(s));
  d.setUTCMonth(d.getUTCMonth() + n);
  return toStr(d);
}

export function resolveRange(from?: string, to?: string): { from: string; to: string } {
  const today = todayWib();
  let f = isValidDate(from) ? from : monthStart(today);
  let t = isValidDate(to) ? to : today;
  if (f > t) [f, t] = [t, f];
  return { from: f, to: t };
}

export function datePresets() {
  const today = todayWib();
  const lastMonthStart = addMonthsStart(today, -1);
  return [
    { label: "Bulan ini", from: monthStart(today), to: today },
    { label: "Bulan lalu", from: lastMonthStart, to: monthEnd(lastMonthStart.slice(0, 7)) },
    { label: "30 hari terakhir", from: addDays(today, -29), to: today },
    { label: "Tahun ini", from: `${today.slice(0, 4)}-01-01`, to: today },
  ];
}
