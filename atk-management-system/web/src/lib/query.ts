export const PAGE_SIZE = 20;

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parsePage(v?: string): number {
  const n = Number.parseInt(v ?? "1", 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

// Buang karakter yang bermakna khusus pada filter PostgREST (.or) dan LIKE
export function sanitizeSearch(q?: string): string {
  return (q ?? "")
    .replace(/[,()%*\\_:"]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}
