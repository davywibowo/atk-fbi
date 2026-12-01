import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ATK Management System",
  description: "Pengelolaan alat tulis kantor: stok, pengambilan karyawan, dan laporan.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body className="antialiased text-slate-900">{children}</body>
    </html>
  );
}
