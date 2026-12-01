"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { RealtimeSync } from "@/components/realtime-sync";
import {
  BarChart3,
  Boxes,
  Building2,
  ClipboardPen,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ScrollText,
  Settings,
  Tags,
  UserCog,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  LayoutDashboard,
  ClipboardPen,
  Package,
  Boxes,
  History,
  BarChart3,
  Users,
  Building2,
  Tags,
  UserCog,
  ScrollText,
  Settings,
};

export type ShellNavItem = { href: string; label: string; icon: string };
export type ShellUser = { name: string; email: string; roleLabel: string };

function isActive(pathname: string, href: string) {
  // "Catat Pengambilan" (/withdrawals/create) aktif untuk seluruh /withdrawals
  const base = href === "/withdrawals/create" ? "/withdrawals" : href;
  return pathname === base || pathname.startsWith(base + "/");
}

function NavList({ items, pathname }: { items: ShellNavItem[]; pathname: string }) {
  return (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
      {items.map((item) => {
        const Icon = ICONS[item.icon] ?? Package;
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
              active
                ? "bg-slate-800 text-white"
                : "text-slate-300 hover:bg-slate-800/60 hover:text-white"
            }`}
          >
            <Icon className={`h-4 w-4 ${active ? "text-emerald-400" : ""}`} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <div className="flex h-16 items-center gap-3 border-b border-slate-800 px-5">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-slate-900">
        <Boxes className="h-5 w-5" />
      </div>
      <span className="text-sm font-semibold text-white">ATK Management</span>
    </div>
  );
}

export function AppShell({
  items,
  user,
  logoutAction,
  children,
}: {
  items: ShellNavItem[];
  user: ShellUser;
  logoutAction: () => Promise<void>;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // Tutup menu mobile setiap pindah halaman
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Sidebar desktop */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col bg-slate-900 lg:flex">
        <Brand />
        <NavList items={items} pathname={pathname} />
      </aside>

      {/* Menu mobile */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            aria-label="Tutup menu"
            className="absolute inset-0 bg-slate-900/50"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col bg-slate-900">
            <div className="flex items-center justify-between pr-3">
              <Brand />
              <button
                aria-label="Tutup menu"
                onClick={() => setOpen(false)}
                className="rounded-lg p-2 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <NavList items={items} pathname={pathname} />
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <button
            aria-label="Buka menu"
            onClick={() => setOpen(true)}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="hidden lg:block" />

          <div className="flex items-center gap-3">
            <RealtimeSync />
            <Link href="/profile" className="text-right leading-tight hover:opacity-80">
              <p className="max-w-[10rem] truncate text-sm font-medium text-slate-900 sm:max-w-xs">
                {user.name}
              </p>
              <p className="text-xs text-slate-500">{user.roleLabel}</p>
            </Link>
            <form action={logoutAction}>
              <button
                type="submit"
                title="Keluar"
                aria-label="Keluar"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <LogOut className="h-5 w-5" />
              </button>
            </form>
          </div>
        </header>

        <main className="p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
