// Sumber tunggal aturan akses route & menu.
// File ini dipakai di middleware (edge) — jangan impor modul Node/React di sini.

export type RoleCode = "super_admin" | "admin_atk" | "viewer";

export const ROLE_LABEL: Record<RoleCode, string> = {
  super_admin: "Super Admin",
  admin_atk: "Admin ATK",
  viewer: "Viewer / Manajemen",
};

const ALL: RoleCode[] = ["super_admin", "admin_atk", "viewer"];
const MANAGE: RoleCode[] = ["super_admin", "admin_atk"];
const SUPER: RoleCode[] = ["super_admin"];

// Prefix terpanjang yang cocok menang. Route yang tidak terdaftar
// dapat diakses semua pengguna aktif yang sudah login.
const ROUTE_RULES: { prefix: string; roles: RoleCode[] }[] = [
  { prefix: "/users", roles: SUPER },
  { prefix: "/audit-logs", roles: SUPER },
  { prefix: "/settings", roles: SUPER },
  { prefix: "/products/create", roles: MANAGE },
  { prefix: "/categories", roles: MANAGE },
  { prefix: "/employees", roles: MANAGE },
  { prefix: "/departments", roles: MANAGE },
  { prefix: "/inventory/adjust", roles: SUPER },
  { prefix: "/inventory/incoming", roles: MANAGE },
  { prefix: "/withdrawals", roles: MANAGE },
];

export function canAccess(pathname: string, role: RoleCode): boolean {
  const rule = ROUTE_RULES.filter(
    (r) => pathname === r.prefix || pathname.startsWith(r.prefix + "/")
  ).sort((a, b) => b.prefix.length - a.prefix.length)[0];
  return rule ? rule.roles.includes(role) : true;
}

export type NavItem = {
  href: string;
  label: string;
  icon: string; // nama ikon lucide; dipetakan di komponen klien
  roles: RoleCode[];
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: "LayoutDashboard", roles: ALL },
  { href: "/withdrawals/create", label: "Catat Pengambilan", icon: "ClipboardPen", roles: MANAGE },
  { href: "/products", label: "Produk ATK", icon: "Package", roles: ALL },
  { href: "/inventory", label: "Stok", icon: "Boxes", roles: ALL },
  { href: "/history", label: "Riwayat Transaksi", icon: "History", roles: ALL },
  { href: "/reports", label: "Laporan", icon: "BarChart3", roles: ALL },
  { href: "/employees", label: "Karyawan", icon: "Users", roles: MANAGE },
  { href: "/departments", label: "Departemen", icon: "Building2", roles: MANAGE },
  { href: "/categories", label: "Kategori", icon: "Tags", roles: MANAGE },
  { href: "/users", label: "Pengguna", icon: "UserCog", roles: SUPER },
  { href: "/audit-logs", label: "Audit Log", icon: "ScrollText", roles: SUPER },
  { href: "/settings", label: "Pengaturan", icon: "Settings", roles: SUPER },
];
