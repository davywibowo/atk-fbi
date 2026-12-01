import Link from "next/link";
import { ShieldAlert } from "lucide-react";

export const metadata = { title: "Akses ditolak — ATK Management System" };

export default function ForbiddenPage() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <ShieldAlert className="h-12 w-12 text-orange-500" />
      <h1 className="mt-4 text-xl font-semibold text-slate-900">Akses ditolak</h1>
      <p className="mt-2 text-sm text-slate-500">
        Peran Anda tidak memiliki izin untuk membuka halaman ini. Hubungi Super Admin jika Anda
        merasa ini keliru.
      </p>
      <Link
        href="/dashboard"
        className="mt-6 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
      >
        Kembali ke Dashboard
      </Link>
    </div>
  );
}
