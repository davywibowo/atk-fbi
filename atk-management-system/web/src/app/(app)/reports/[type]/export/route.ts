import { NextResponse, type NextRequest } from "next/server";
import { getSessionProfile } from "@/lib/auth";
import { formatDate, formatDateTime } from "@/lib/format";
import { buildWorkbook } from "@/lib/excel";
import { REPORT_META, describeFilters, getReport, isReportType, parseFilters } from "@/lib/reports";
import { getCompanyName } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ type: string }> }) {
  // Otorisasi dilakukan di sini (route handler tidak dilindungi layout)
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Sesi berakhir. Silakan masuk kembali." }, { status: 401 });
  if (profile.role !== "super_admin" && profile.role !== "admin_atk") {
    return NextResponse.json({ error: "Anda tidak memiliki izin mengekspor laporan." }, { status: 403 });
  }

  const { type } = await ctx.params;
  if (!isReportType(type)) return NextResponse.json({ error: "Jenis laporan tidak dikenal." }, { status: 404 });

  // Filter yang sama persis dengan tampilan layar → hasil ekspor = data yang disaring
  const sp: Record<string, string> = Object.fromEntries(req.nextUrl.searchParams.entries());
  const f = parseFilters(sp);

  try {
    const [report, company, filterText] = await Promise.all([
      getReport(type, f),
      getCompanyName(),
      describeFilters(type, f),
    ]);

    const hasPeriod = REPORT_META[type].filters.includes("period");
    const periodText = hasPeriod
      ? `${formatDate(f.from)} – ${formatDate(f.to)}`
      : `Posisi per ${formatDate(new Date())}`;

    const bytes = await buildWorkbook(report, {
      company,
      periodText,
      filterText: filterText + (report.truncated ? " · DATA DIPOTONG (batas 20.000 baris), persempit filter" : ""),
      generatedAt: formatDateTime(new Date()) + " WIB",
      generatedBy: profile.fullName || profile.email,
    });

    // Catat ekspor di audit log (kegagalan pencatatan tidak menggagalkan unduhan)
    const supabase = await createClient();
    await supabase.rpc("fn_log_report_export", { p_report: type, p_details: { ...f, rows: report.main.rows.length } });

    const name = hasPeriod ? `${type}_${f.from}_${f.to}.xlsx` : `${type}_${f.to}.xlsx`;
    return new NextResponse(bytes as BodyInit, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="atk-${name}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Laporan tidak dapat dibuat. Silakan coba lagi." }, { status: 500 });
  }
}
