import "server-only";
import { isValidDate, monthEnd, monthStart, todayWib } from "@/lib/dates";
import { MOVEMENT_REASON_LABEL, MOVEMENT_TYPE_LABEL } from "@/lib/labels";
import { UUID_RE } from "@/lib/query";
import { createClient } from "@/lib/supabase/server";

export type ColType = "text" | "int" | "money" | "pct" | "date" | "datetime";
export type Col = { key: string; label: string; type: ColType; width?: number; sum?: boolean };
export type Row = Record<string, string | number | null>;
export type Sheet = { name: string; title: string; columns: Col[]; rows: Row[]; showTotals: boolean };

export const REPORT_TYPES = ["monthly", "departments", "employees", "products", "incoming", "inventory", "movements"] as const;
export type ReportType = (typeof REPORT_TYPES)[number];
export const isReportType = (v: string): v is ReportType => (REPORT_TYPES as readonly string[]).includes(v);

export type FilterKey = "period" | "employee" | "department" | "product" | "category";

export const REPORT_META: Record<ReportType, { title: string; description: string; filters: FilterKey[] }> = {
  monthly: {
    title: "Laporan Pengambilan ATK Bulanan",
    description: "Rincian setiap barang yang diambil pada periode terpilih, lengkap dengan ringkasan per departemen.",
    filters: ["period", "employee", "department", "product", "category"],
  },
  departments: {
    title: "Laporan Pengeluaran per Departemen",
    description: "Jumlah transaksi, total pengeluaran, dan persentase kontribusi tiap departemen.",
    filters: ["period", "department"],
  },
  employees: {
    title: "Laporan Pengambilan per Karyawan",
    description: "Total pengambilan setiap karyawan beserta ringkasan per departemen.",
    filters: ["period", "employee", "department"],
  },
  products: {
    title: "Laporan Penggunaan Produk",
    description: "Jumlah dan nilai pemakaian setiap produk pada periode terpilih.",
    filters: ["period", "employee", "department", "product", "category"],
  },
  incoming: {
    title: "Laporan Stok Masuk",
    description: "Seluruh barang masuk beserta supplier dan harga beli.",
    filters: ["period", "product", "category"],
  },
  inventory: {
    title: "Laporan Saldo Persediaan",
    description: "Posisi stok seluruh produk aktif saat laporan dibuat, beserta nilai persediaan.",
    filters: ["product", "category"],
  },
  movements: {
    title: "Laporan Pergerakan Stok",
    description: "Buku besar seluruh perubahan stok (masuk, keluar, penyesuaian, pembatalan).",
    filters: ["period", "product", "category"],
  },
};

export type ReportFilters = {
  from: string;
  to: string;
  month: string;
  employee: string;
  department: string;
  product: string;
  category: string;
};

export type ReportData = {
  type: ReportType;
  title: string;
  main: Sheet;
  extra?: Sheet;
  truncated: boolean;
};

export function parseFilters(sp: Record<string, string | undefined>): ReportFilters {
  const today = todayWib();
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month ?? "") ? (sp.month as string) : "";
  let from = month ? `${month}-01` : isValidDate(sp.from) ? sp.from : monthStart(today);
  let to = month ? monthEnd(month) : isValidDate(sp.to) ? sp.to : today;
  if (from > to) [from, to] = [to, from];
  const id = (v?: string) => (v && UUID_RE.test(v) ? v : "");
  return { from, to, month, employee: id(sp.employee), department: id(sp.department), product: id(sp.product), category: id(sp.category) };
}

// ---------- util ----------
type One<T> = T | T[] | null;
const one = <T,>(v: One<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);
const num = (v: unknown) => Number(v ?? 0);
const MAX_ROWS = 20000;

type Page = { data: unknown[] | null; error: unknown };

async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<Page>): Promise<{ rows: T[]; truncated: boolean }> {
  const size = 1000;
  const out: T[] = [];
  for (let off = 0; off < MAX_ROWS; off += size) {
    const { data, error } = await build(off, off + size - 1);
    if (error) throw new Error("Gagal memuat data laporan.");
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < size) return { rows: out, truncated: false };
  }
  return { rows: out, truncated: true };
}

const startTs = (d: string) => `${d}T00:00:00+07:00`; // hari kalender WIB
const endTs = (d: string) => `${d}T23:59:59.999+07:00`;

export function computeTotals(sheet: Sheet): Row {
  const t: Row = {};
  for (const c of sheet.columns) if (c.sum) t[c.key] = sheet.rows.reduce((s, r) => s + num(r[c.key]), 0);
  return t;
}

// ---------- pengambil data ----------
type LineRow = {
  product_id: string;
  product_sku: string;
  product_name: string;
  unit_name: string;
  quantity: number;
  quantity_base: number;
  unit_price: number | string;
  subtotal: number | string;
  line_no: number;
  transactions: One<{
    transaction_no: string;
    transaction_date: string;
    employee_id: string;
    employee_name: string;
    department_id: string;
    department_name: string;
  }>;
};

async function fetchLines(f: ReportFilters) {
  const supabase = await createClient();
  const sel =
    "id, product_id, product_sku, product_name, unit_name, quantity, quantity_base, unit_price, subtotal, line_no, transactions!inner(transaction_no, transaction_date, employee_id, employee_name, department_id, department_name, status)" +
    (f.category ? ", products!inner(category_id)" : "");

  return fetchAll<LineRow>((a, b) => {
    let q = supabase
      .from("transaction_details")
      .select(sel)
      .eq("transactions.status", "completed")
      .gte("transactions.transaction_date", f.from)
      .lte("transactions.transaction_date", f.to);
    if (f.employee) q = q.eq("transactions.employee_id", f.employee);
    if (f.department) q = q.eq("transactions.department_id", f.department);
    if (f.product) q = q.eq("product_id", f.product);
    if (f.category) q = q.eq("products.category_id", f.category);
    return q.order("id").range(a, b);
  });
}

function deptSheet(name: string, title: string, items: { dept: string; tx: string; total: number }[]): Sheet {
  const m = new Map<string, { txs: Set<string>; total: number }>();
  for (const i of items) {
    const e = m.get(i.dept) ?? { txs: new Set<string>(), total: 0 };
    e.txs.add(i.tx);
    e.total += i.total;
    m.set(i.dept, e);
  }
  const rows: Row[] = [...m.entries()]
    .map(([dept, e]) => ({ department: dept, tx_count: e.txs.size, total: e.total }))
    .sort((a, b) => b.total - a.total);
  return {
    name,
    title,
    showTotals: false, // jumlah transaksi antar departemen tidak boleh dijumlahkan ganda
    columns: [
      { key: "department", label: "Departemen", type: "text", width: 30 },
      { key: "tx_count", label: "Jumlah Transaksi", type: "int", width: 18 },
      { key: "total", label: "Total Pengeluaran", type: "money", width: 22, sum: true },
    ],
    rows,
  };
}

async function reportMonthly(f: ReportFilters): Promise<ReportData> {
  const { rows: lines, truncated } = await fetchLines(f);
  const rows = lines
    .map((l) => {
      const t = one(l.transactions);
      return {
        date: t?.transaction_date ?? "",
        no: t?.transaction_no ?? "",
        employee: t?.employee_name ?? "",
        department: t?.department_name ?? "",
        product: l.product_name,
        qty: l.quantity,
        unit: l.unit_name,
        price: num(l.unit_price),
        subtotal: num(l.subtotal),
        line: l.line_no,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no) || a.line - b.line);

  const extra = deptSheet(
    "Ringkasan Departemen",
    "Ringkasan Pengeluaran per Departemen",
    rows.map((r) => ({ dept: r.department, tx: r.no, total: r.subtotal }))
  );

  return {
    type: "monthly",
    title: REPORT_META.monthly.title,
    truncated,
    extra,
    main: {
      name: "Pengambilan",
      title: REPORT_META.monthly.title,
      showTotals: true,
      columns: [
        { key: "date", label: "Tanggal", type: "date", width: 13 },
        { key: "no", label: "No. Transaksi", type: "text", width: 18 },
        { key: "employee", label: "Karyawan", type: "text", width: 26 },
        { key: "department", label: "Departemen", type: "text", width: 20 },
        { key: "product", label: "Produk", type: "text", width: 30 },
        { key: "qty", label: "Jumlah", type: "int", width: 10 },
        { key: "unit", label: "Satuan", type: "text", width: 10 },
        { key: "price", label: "Harga Satuan", type: "money", width: 16 },
        { key: "subtotal", label: "Subtotal", type: "money", width: 18, sum: true },
      ],
      rows: rows.map((r) => ({
        date: r.date,
        no: r.no,
        employee: r.employee,
        department: r.department,
        product: r.product,
        qty: r.qty,
        unit: r.unit,
        price: r.price,
        subtotal: r.subtotal,
      })),
    },
  };
}

async function reportDepartments(f: ReportFilters): Promise<ReportData> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_department_stats", { p_from: f.from, p_to: f.to });
  if (error) throw new Error("Gagal memuat data laporan.");

  let list = (data ?? []) as { department_id: string; department_name: string; tx_count: number; total: number | string }[];
  if (f.department) list = list.filter((d) => d.department_id === f.department);
  const grand = list.reduce((s, d) => s + num(d.total), 0);

  return {
    type: "departments",
    title: REPORT_META.departments.title,
    truncated: false,
    main: {
      name: "Per Departemen",
      title: REPORT_META.departments.title,
      showTotals: true,
      columns: [
        { key: "department", label: "Departemen", type: "text", width: 30 },
        { key: "tx_count", label: "Jumlah Transaksi", type: "int", width: 18, sum: true },
        { key: "total", label: "Total Pengeluaran", type: "money", width: 22, sum: true },
        { key: "share", label: "Persentase", type: "pct", width: 14 },
      ],
      rows: list.map((d) => ({
        department: d.department_name,
        tx_count: Number(d.tx_count),
        total: num(d.total),
        share: grand > 0 ? num(d.total) / grand : 0,
      })),
    },
  };
}

type TxRow = {
  id: string;
  employee_id: string;
  employee_name: string;
  department_name: string;
  transaction_date: string;
  total_amount: number | string;
};

async function reportEmployees(f: ReportFilters): Promise<ReportData> {
  const supabase = await createClient();
  const { rows: txs, truncated } = await fetchAll<TxRow>((a, b) => {
    let q = supabase
      .from("transactions")
      .select("id, employee_id, employee_name, department_name, transaction_date, total_amount")
      .eq("status", "completed")
      .gte("transaction_date", f.from)
      .lte("transaction_date", f.to);
    if (f.employee) q = q.eq("employee_id", f.employee);
    if (f.department) q = q.eq("department_id", f.department);
    return q.order("id").range(a, b);
  });

  const m = new Map<string, { name: string; dept: string; count: number; total: number; last: string }>();
  for (const t of txs) {
    const e = m.get(t.employee_id) ?? { name: t.employee_name, dept: t.department_name, count: 0, total: 0, last: "" };
    e.count += 1;
    e.total += num(t.total_amount);
    if (t.transaction_date >= e.last) {
      e.last = t.transaction_date;
      e.dept = t.department_name;
    }
    m.set(t.employee_id, e);
  }

  return {
    type: "employees",
    title: REPORT_META.employees.title,
    truncated,
    extra: deptSheet(
      "Ringkasan Departemen",
      "Ringkasan Pengeluaran per Departemen",
      txs.map((t) => ({ dept: t.department_name, tx: t.id, total: num(t.total_amount) }))
    ),
    main: {
      name: "Per Karyawan",
      title: REPORT_META.employees.title,
      showTotals: true,
      columns: [
        { key: "employee", label: "Karyawan", type: "text", width: 28 },
        { key: "department", label: "Departemen", type: "text", width: 22 },
        { key: "tx_count", label: "Jumlah Transaksi", type: "int", width: 18, sum: true },
        { key: "last", label: "Terakhir Mengambil", type: "date", width: 18 },
        { key: "total", label: "Total Pengambilan", type: "money", width: 22, sum: true },
      ],
      rows: [...m.values()]
        .sort((a, b) => b.total - a.total)
        .map((e) => ({ employee: e.name, department: e.dept, tx_count: e.count, last: e.last, total: e.total })),
    },
  };
}

type ProdRow = {
  id: string;
  sku: string;
  name: string;
  category_id: string | null;
  category_name: string | null;
  current_stock: number;
  min_stock: number;
  base_unit: string | null;
  base_price: number | string | null;
  is_low_stock: boolean;
};

async function fetchProducts(f: ReportFilters, activeOnly: boolean) {
  const supabase = await createClient();
  return fetchAll<ProdRow>((a, b) => {
    let q = supabase
      .from("v_products")
      .select("id, sku, name, category_id, category_name, current_stock, min_stock, base_unit, base_price, is_low_stock");
    if (activeOnly) q = q.eq("status", "active");
    if (f.category) q = q.eq("category_id", f.category);
    if (f.product) q = q.eq("id", f.product);
    return q.order("name").order("id").range(a, b);
  });
}

async function reportProducts(f: ReportFilters): Promise<ReportData> {
  const [{ rows: lines, truncated }, { rows: prods }] = await Promise.all([
    fetchLines(f),
    fetchProducts({ ...f, product: "", category: "" }, false),
  ]);
  const info = new Map(prods.map((p) => [p.id, p]));

  const m = new Map<string, { qty: number; txs: Set<string>; total: number; sku: string; name: string }>();
  for (const l of lines) {
    const e = m.get(l.product_id) ?? { qty: 0, txs: new Set<string>(), total: 0, sku: l.product_sku, name: l.product_name };
    e.qty += l.quantity_base;
    e.txs.add(one(l.transactions)?.transaction_no ?? "");
    e.total += num(l.subtotal);
    m.set(l.product_id, e);
  }

  return {
    type: "products",
    title: REPORT_META.products.title,
    truncated,
    main: {
      name: "Penggunaan Produk",
      title: REPORT_META.products.title,
      showTotals: true,
      columns: [
        { key: "sku", label: "SKU", type: "text", width: 14 },
        { key: "product", label: "Produk", type: "text", width: 32 },
        { key: "category", label: "Kategori", type: "text", width: 20 },
        { key: "qty", label: "Jumlah (satuan dasar)", type: "int", width: 22 },
        { key: "unit", label: "Satuan Dasar", type: "text", width: 14 },
        { key: "tx_count", label: "Jumlah Transaksi", type: "int", width: 18 },
        { key: "total", label: "Total Nilai", type: "money", width: 20, sum: true },
      ],
      rows: [...m.entries()]
        .sort((a, b) => b[1].txs.size - a[1].txs.size || b[1].qty - a[1].qty)
        .map(([id, e]) => ({
          sku: e.sku,
          product: e.name,
          category: info.get(id)?.category_name ?? "-",
          qty: e.qty,
          unit: info.get(id)?.base_unit ?? "",
          tx_count: e.txs.size,
          total: e.total,
        })),
    },
  };
}

type MovRow = {
  created_at: string;
  movement_type: string;
  reason: string;
  quantity_base: number;
  stock_before: number;
  stock_after: number;
  input_quantity: number | null;
  input_unit_name: string | null;
  unit_cost: number | string | null;
  supplier: string | null;
  notes: string | null;
  products: One<{ name: string; sku: string }>;
  profiles: One<{ full_name: string }>;
  transactions: One<{ transaction_no: string }>;
};

async function fetchMovements(f: ReportFilters, onlyIn: boolean) {
  const supabase = await createClient();
  return fetchAll<MovRow>((a, b) => {
    let q = supabase
      .from("stock_movements")
      .select(
        "id, created_at, movement_type, reason, quantity_base, stock_before, stock_after, input_quantity, input_unit_name, unit_cost, supplier, notes, products!inner(name, sku, category_id), profiles(full_name), transactions(transaction_no)"
      )
      .gte("created_at", startTs(f.from))
      .lte("created_at", endTs(f.to));
    if (onlyIn) q = q.eq("movement_type", "in");
    if (f.product) q = q.eq("product_id", f.product);
    if (f.category) q = q.eq("products.category_id", f.category);
    return q.order("created_at").order("id").range(a, b);
  });
}

async function reportIncoming(f: ReportFilters): Promise<ReportData> {
  const { rows, truncated } = await fetchMovements(f, true);
  return {
    type: "incoming",
    title: REPORT_META.incoming.title,
    truncated,
    main: {
      name: "Stok Masuk",
      title: REPORT_META.incoming.title,
      showTotals: true,
      columns: [
        { key: "at", label: "Waktu", type: "datetime", width: 20 },
        { key: "sku", label: "SKU", type: "text", width: 14 },
        { key: "product", label: "Produk", type: "text", width: 30 },
        { key: "qty", label: "Jumlah", type: "int", width: 10 },
        { key: "unit", label: "Satuan", type: "text", width: 10 },
        { key: "qty_base", label: "Jumlah (satuan dasar)", type: "int", width: 22 },
        { key: "reason", label: "Jenis", type: "text", width: 20 },
        { key: "supplier", label: "Supplier", type: "text", width: 22 },
        { key: "cost", label: "Harga Beli / Satuan", type: "money", width: 20 },
        { key: "value", label: "Nilai Pembelian", type: "money", width: 20, sum: true },
        { key: "by", label: "Dicatat Oleh", type: "text", width: 20 },
        { key: "notes", label: "Catatan", type: "text", width: 28 },
      ],
      rows: rows.map((m) => ({
        at: m.created_at,
        sku: one(m.products)?.sku ?? "",
        product: one(m.products)?.name ?? "",
        qty: m.input_quantity,
        unit: m.input_unit_name,
        qty_base: m.quantity_base,
        reason: MOVEMENT_REASON_LABEL[m.reason] ?? m.reason,
        supplier: m.supplier,
        cost: m.unit_cost === null ? null : num(m.unit_cost),
        value: m.unit_cost !== null && m.input_quantity ? num(m.unit_cost) * m.input_quantity : null,
        by: one(m.profiles)?.full_name ?? "",
        notes: m.notes,
      })),
    },
  };
}

async function reportMovements(f: ReportFilters): Promise<ReportData> {
  const { rows, truncated } = await fetchMovements(f, false);
  return {
    type: "movements",
    title: REPORT_META.movements.title,
    truncated,
    main: {
      name: "Pergerakan Stok",
      title: REPORT_META.movements.title,
      showTotals: false,
      columns: [
        { key: "at", label: "Waktu", type: "datetime", width: 20 },
        { key: "sku", label: "SKU", type: "text", width: 14 },
        { key: "product", label: "Produk", type: "text", width: 30 },
        { key: "type", label: "Jenis", type: "text", width: 14 },
        { key: "reason", label: "Alasan", type: "text", width: 22 },
        { key: "qty", label: "Jumlah (satuan dasar)", type: "int", width: 22 },
        { key: "before", label: "Stok Sebelum", type: "int", width: 14 },
        { key: "after", label: "Stok Sesudah", type: "int", width: 14 },
        { key: "tx", label: "No. Transaksi", type: "text", width: 18 },
        { key: "by", label: "Oleh", type: "text", width: 20 },
      ],
      rows: rows.map((m) => ({
        at: m.created_at,
        sku: one(m.products)?.sku ?? "",
        product: one(m.products)?.name ?? "",
        type: MOVEMENT_TYPE_LABEL[m.movement_type] ?? m.movement_type,
        reason: MOVEMENT_REASON_LABEL[m.reason] ?? m.reason,
        qty: m.quantity_base,
        before: m.stock_before,
        after: m.stock_after,
        tx: one(m.transactions)?.transaction_no ?? "",
        by: one(m.profiles)?.full_name ?? "",
      })),
    },
  };
}

async function reportInventory(f: ReportFilters): Promise<ReportData> {
  const { rows, truncated } = await fetchProducts(f, true);
  return {
    type: "inventory",
    title: REPORT_META.inventory.title,
    truncated,
    main: {
      name: "Saldo Persediaan",
      title: REPORT_META.inventory.title,
      showTotals: true,
      columns: [
        { key: "sku", label: "SKU", type: "text", width: 14 },
        { key: "product", label: "Produk", type: "text", width: 32 },
        { key: "category", label: "Kategori", type: "text", width: 20 },
        { key: "stock", label: "Stok", type: "int", width: 12 },
        { key: "unit", label: "Satuan Dasar", type: "text", width: 14 },
        { key: "min", label: "Stok Minimum", type: "int", width: 14 },
        { key: "status", label: "Kondisi", type: "text", width: 12 },
        { key: "price", label: "Harga Dasar", type: "money", width: 16 },
        { key: "value", label: "Nilai Persediaan", type: "money", width: 20, sum: true },
      ],
      rows: rows.map((p) => ({
        sku: p.sku,
        product: p.name,
        category: p.category_name ?? "-",
        stock: p.current_stock,
        unit: p.base_unit ?? "",
        min: p.min_stock,
        status: p.current_stock <= 0 ? "Habis" : p.is_low_stock ? "Menipis" : "Aman",
        price: num(p.base_price),
        value: p.current_stock * num(p.base_price),
      })),
    },
  };
}

export async function getReport(type: ReportType, f: ReportFilters): Promise<ReportData> {
  switch (type) {
    case "monthly":
      return reportMonthly(f);
    case "departments":
      return reportDepartments(f);
    case "employees":
      return reportEmployees(f);
    case "products":
      return reportProducts(f);
    case "incoming":
      return reportIncoming(f);
    case "movements":
      return reportMovements(f);
    case "inventory":
      return reportInventory(f);
  }
}

// Deskripsi filter yang aktif (untuk header file Excel)
export async function describeFilters(type: ReportType, f: ReportFilters): Promise<string> {
  const supabase = await createClient();
  const wanted = REPORT_META[type].filters;
  const parts: string[] = [];

  const lookup = async (label: string, table: string, col: string, id: string) => {
    const { data } = await supabase.from(table).select(col).eq("id", id).maybeSingle();
    const name = (data as unknown as Record<string, string> | null)?.[col];
    parts.push(`${label}: ${name ?? "-"}`);
  };

  if (wanted.includes("employee") && f.employee) await lookup("Karyawan", "employees", "full_name", f.employee);
  if (wanted.includes("department") && f.department) await lookup("Departemen", "departments", "name", f.department);
  if (wanted.includes("product") && f.product) await lookup("Produk", "products", "name", f.product);
  if (wanted.includes("category") && f.category) await lookup("Kategori", "categories", "name", f.category);
  return parts.join(" · ");
}
