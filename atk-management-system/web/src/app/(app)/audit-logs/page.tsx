import { Search } from "lucide-react";
import { Pagination } from "@/components/pagination";
import { Badge, EmptyState, PageHeader, btnSecondary, inputClass } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { ACTION_LABEL, ENTITY_LABEL } from "@/lib/audit-labels";
import { isValidDate } from "@/lib/dates";
import { formatDateTime } from "@/lib/format";
import { parsePage, sanitizeSearch } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Audit Log — ATK Management System" };

const PAGE = 30;

type Log = {
  id: number;
  user_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
};

const short = (v: unknown) => {
  const s = typeof v === "object" && v !== null ? JSON.stringify(v) : String(v ?? "-");
  return s.length > 40 ? `${s.slice(0, 39)}…` : s;
};

// Ringkasan satu baris: field yang berubah, atau nilai penting dari detail
function summarize(log: Log): string {
  const d = log.details;
  if (!d) return "";
  if (log.action === "update" && d.old && d.new) {
    const o = d.old as Record<string, unknown>;
    const n = d.new as Record<string, unknown>;
    const changes = Object.keys(n)
      .filter((k) => JSON.stringify(o[k]) !== JSON.stringify(n[k]))
      .slice(0, 4)
      .map((k) => `${k}: ${short(o[k])} → ${short(n[k])}`);
    return changes.join("; ");
  }
  if (log.action === "create" && d.new) {
    const n = d.new as Record<string, unknown>;
    return short(n.name ?? n.full_name ?? n.sku ?? n.key ?? log.entity_id);
  }
  return Object.entries(d)
    .slice(0, 5)
    .map(([k, v]) => `${k}: ${short(v)}`)
    .join("; ");
}

export default async function AuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; entity?: string; user?: string; from?: string; to?: string; page?: string }>;
}) {
  await requireRole(["super_admin"]);
  const sp = await searchParams;

  const page = parsePage(sp.page);
  const action = sp.action && sp.action in ACTION_LABEL ? sp.action : "";
  const entity = sp.entity && sp.entity in ENTITY_LABEL ? sp.entity : "";
  const user = sanitizeSearch(sp.user);
  const from = isValidDate(sp.from) ? sp.from : "";
  const to = isValidDate(sp.to) ? sp.to : "";

  const supabase = await createClient();
  let query = supabase
    .from("audit_logs")
    .select("id, user_email, action, entity_type, entity_id, details, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range((page - 1) * PAGE, page * PAGE - 1);

  if (action) query = query.eq("action", action);
  if (entity) query = query.eq("entity_type", entity);
  if (user) query = query.ilike("user_email", `%${user}%`);
  if (from) query = query.gte("created_at", `${from}T00:00:00+07:00`);
  if (to) query = query.lte("created_at", `${to}T23:59:59.999+07:00`);

  const { data, count } = await query;
  const logs = (data ?? []) as Log[];

  const params: Record<string, string> = {};
  if (action) params.action = action;
  if (entity) params.entity = entity;
  if (user) params.user = user;
  if (from) params.from = from;
  if (to) params.to = to;

  return (
    <div className="space-y-6">
      <PageHeader title="Audit Log" description="Jejak aktivitas pengguna. Catatan bersifat permanen dan tidak dapat diubah atau dihapus." />

      <form method="get" className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_9rem_9rem_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input name="user" defaultValue={user} placeholder="Email pengguna..." className={`${inputClass} pl-9`} />
        </div>
        <select name="action" defaultValue={action} className={inputClass} aria-label="Aksi">
          <option value="">Semua aksi</option>
          {Object.entries(ACTION_LABEL).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <select name="entity" defaultValue={entity} className={inputClass} aria-label="Entitas">
          <option value="">Semua entitas</option>
          {Object.entries(ENTITY_LABEL).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <input type="date" name="from" defaultValue={from} className={inputClass} aria-label="Dari tanggal" />
        <input type="date" name="to" defaultValue={to} className={inputClass} aria-label="Sampai tanggal" />
        <button type="submit" className={btnSecondary}>Terapkan</button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        {logs.length === 0 ? (
          <EmptyState message="Belum ada aktivitas yang cocok dengan filter." />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Waktu</th>
                <th className="px-5 py-3 font-medium">Pengguna</th>
                <th className="px-5 py-3 font-medium">Aksi</th>
                <th className="px-5 py-3 font-medium">Entitas</th>
                <th className="px-5 py-3 font-medium">Ringkasan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id} className="align-top">
                  <td className="whitespace-nowrap px-5 py-3 text-slate-600">{formatDateTime(l.created_at)}</td>
                  <td className="px-5 py-3 text-slate-900">{l.user_email ?? <span className="text-slate-400">Sistem</span>}</td>
                  <td className="px-5 py-3"><Badge tone={l.action === "login" ? "slate" : "green"}>{ACTION_LABEL[l.action] ?? l.action}</Badge></td>
                  <td className="px-5 py-3 text-slate-700">{ENTITY_LABEL[l.entity_type] ?? l.entity_type}</td>
                  <td className="px-5 py-3 text-slate-600">
                    <p>{summarize(l)}</p>
                    {l.details && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs text-emerald-700">Detail lengkap</summary>
                        <pre className="mt-1 max-w-xl overflow-x-auto rounded bg-slate-50 p-2 text-xs text-slate-700">
                          {JSON.stringify(l.details, null, 2)}
                        </pre>
                      </details>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Pagination page={page} total={count ?? 0} pageSize={PAGE} basePath="/audit-logs" params={params} />
    </div>
  );
}
