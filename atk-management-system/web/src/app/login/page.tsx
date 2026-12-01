import { Boxes } from "lucide-react";
import { LoginForm } from "./login-form";

export const metadata = { title: "Masuk — ATK Management System" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-white">
            <Boxes className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-semibold text-slate-900">ATK Management System</h1>
          <p className="mt-1 text-sm text-slate-500">Masuk untuk mengelola alat tulis kantor</p>
        </div>

        {error === "nonaktif" && (
          <p role="alert" className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Akun Anda tidak aktif atau belum memiliki profil. Hubungi Super Admin.
          </p>
        )}

        <LoginForm next={next ?? ""} />
      </div>
    </main>
  );
}
