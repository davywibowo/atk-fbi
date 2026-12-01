import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function Pagination({
  page,
  total,
  pageSize,
  basePath,
  params,
}: {
  page: number;
  total: number;
  pageSize: number;
  basePath: string;
  params: Record<string, string>;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const href = (p: number) => {
    const sp = new URLSearchParams(params);
    sp.set("page", String(p));
    return `${basePath}?${sp.toString()}`;
  };
  const btn = "inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm";

  return (
    <div className="flex items-center justify-between gap-3 text-sm text-slate-500">
      <p>
        {total} data · Halaman {Math.min(page, pages)} dari {pages}
      </p>
      {pages > 1 && (
        <div className="flex gap-2">
          {page > 1 ? (
            <Link href={href(page - 1)} className={`${btn} text-slate-700 hover:bg-slate-50`}>
              <ChevronLeft className="h-4 w-4" /> Sebelumnya
            </Link>
          ) : (
            <span className={`${btn} opacity-50`}>
              <ChevronLeft className="h-4 w-4" /> Sebelumnya
            </span>
          )}
          {page < pages ? (
            <Link href={href(page + 1)} className={`${btn} text-slate-700 hover:bg-slate-50`}>
              Berikutnya <ChevronRight className="h-4 w-4" />
            </Link>
          ) : (
            <span className={`${btn} opacity-50`}>
              Berikutnya <ChevronRight className="h-4 w-4" />
            </span>
          )}
        </div>
      )}
    </div>
  );
}
