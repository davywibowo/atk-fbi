"use client";

import { useEffect } from "react";
import { AlertCircle } from "lucide-react";

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <AlertCircle className="h-12 w-12 text-red-500" />
      <h1 className="mt-4 text-xl font-semibold text-slate-900">Terjadi kesalahan</h1>
      <p className="mt-2 text-sm text-slate-500">
        Halaman tidak dapat dimuat. Data Anda aman dan tidak berubah. Silakan coba lagi.
      </p>
      <button
        onClick={reset}
        className="mt-6 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
      >
        Coba lagi
      </button>
    </div>
  );
}
