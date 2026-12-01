import "server-only";
import ExcelJS from "exceljs";
import { formatDateTime } from "@/lib/format";
import { computeTotals, type Col, type ReportData, type Row, type Sheet } from "@/lib/reports";

export type ExcelMeta = {
  company: string;
  periodText: string;
  filterText: string;
  generatedAt: string;
  generatedBy: string;
};

const FORMATS: Partial<Record<Col["type"], string>> = {
  money: '"Rp" #,##0',
  int: "#,##0",
  pct: "0.0%",
  date: "dd/mm/yyyy",
};

const THIN = { style: "thin", color: { argb: "FFCBD5E1" } } as const;
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

function toCellValue(col: Col, v: Row[string]): ExcelJS.CellValue {
  if (v === null || v === undefined || v === "") return null;
  if (col.type === "date") {
    const [y, m, d] = String(v).slice(0, 10).split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)); // tanggal murni, tanpa pergeseran zona waktu
  }
  if (col.type === "datetime") return formatDateTime(String(v)); // ditulis sebagai teks WIB
  if (col.type === "int" || col.type === "money" || col.type === "pct") return Number(v);
  return String(v);
}

function writeSheet(wb: ExcelJS.Workbook, sheet: Sheet, meta: ExcelMeta) {
  const ws = wb.addWorksheet(sheet.name.slice(0, 31));
  const n = sheet.columns.length;
  let r = 1;

  const line = (text: string, font: Partial<ExcelJS.Font>) => {
    const cell = ws.getRow(r).getCell(1);
    cell.value = text;
    cell.font = font;
    if (n > 1) ws.mergeCells(r, 1, r, n);
    r += 1;
  };

  line(meta.company, { bold: true, size: 14 });
  line(sheet.title, { bold: true, size: 12 });
  line(`Periode: ${meta.periodText}`, {});
  if (meta.filterText) line(`Filter: ${meta.filterText}`, {});
  line(`Dibuat: ${meta.generatedAt} oleh ${meta.generatedBy}`, { italic: true, color: { argb: "FF64748B" } });
  r += 1;

  // Header tabel
  const headerRow = ws.getRow(r);
  sheet.columns.forEach((c, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = c.label;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = BORDER;
    ws.getColumn(i + 1).width = c.width ?? 16;
  });
  headerRow.height = 22;
  const headerNo = r;
  r += 1;

  // Data
  for (const data of sheet.rows) {
    const row = ws.getRow(r);
    sheet.columns.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      cell.value = toCellValue(c, data[c.key]);
      const fmt = FORMATS[c.type];
      if (fmt) cell.numFmt = fmt;
      cell.alignment = { vertical: "top", horizontal: c.type === "text" || c.type === "datetime" ? "left" : "right", wrapText: c.type === "text" };
      cell.border = BORDER;
    });
    r += 1;
  }

  // Total
  const totals = computeTotals(sheet);
  if (sheet.showTotals && Object.keys(totals).length > 0) {
    const row = ws.getRow(r);
    sheet.columns.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      if (i === 0 && !(c.key in totals)) cell.value = "TOTAL";
      if (c.key in totals) {
        cell.value = totals[c.key] as number;
        const fmt = FORMATS[c.type];
        if (fmt) cell.numFmt = fmt;
        cell.alignment = { horizontal: "right" };
      }
      cell.font = { bold: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
      cell.border = BORDER;
    });
  }

  if (sheet.rows.length === 0) {
    const cell = ws.getRow(r).getCell(1);
    cell.value = "Tidak ada data untuk filter ini.";
    cell.font = { italic: true, color: { argb: "FF64748B" } };
  }

  ws.views = [{ state: "frozen", ySplit: headerNo }];
  ws.autoFilter = { from: { row: headerNo, column: 1 }, to: { row: headerNo, column: n } };
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}

export async function buildWorkbook(report: ReportData, meta: ExcelMeta): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = meta.company;
  wb.created = new Date();

  writeSheet(wb, report.main, meta);
  if (report.extra) writeSheet(wb, report.extra, meta);

  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}
