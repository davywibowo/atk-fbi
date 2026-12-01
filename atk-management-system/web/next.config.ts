import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ExcelJS dijalankan apa adanya di Node.js (tidak di-bundle) agar ekspor .xlsx stabil
  serverExternalPackages: ["exceljs"],
};

export default nextConfig;
