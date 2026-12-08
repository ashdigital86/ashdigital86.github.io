import ExcelJS from "exceljs";
import Papa from "papaparse";
import { handler } from "@/lib/api";
import { requireApiUser } from "@/lib/auth";
import { EXPORT_COLUMNS, exportRows, parseFilters } from "@/lib/leads/query";
import { getSettings } from "@/lib/settings";

/** Protects spreadsheet users from formula injection in data that came from websites. */
function safeCell(v: string | number) {
  return typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

export const GET = handler(async (req: Request) => {
  const user = await requireApiUser();
  const url = new URL(req.url);
  const format = url.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const rows = await exportRows(parseFilters(url.searchParams), await getSettings(), user.fullName);
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `smartspace-leads-${stamp}.${format}`;
  const clean = rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, safeCell(v)])));

  if (format === "csv") {
    const csv = "﻿" + Papa.unparse({ fields: [...EXPORT_COLUMNS], data: clean.map((r) => EXPORT_COLUMNS.map((c) => r[c])) });
    return new Response(csv, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"` },
    });
  }
  const wb = new ExcelJS.Workbook();
  wb.creator = "SmartSpace Lead Engine";
  const ws = wb.addWorksheet("Leads", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = EXPORT_COLUMNS.map((c) => ({ header: c, key: c, width: Math.min(60, Math.max(14, c.length + 4)) }));
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F2A44" } };
  for (const r of clean) ws.addRow(r);
  ws.autoFilter = { from: "A1", to: { row: 1, column: EXPORT_COLUMNS.length } };
  const about = wb.addWorksheet("About this export");
  about.addRows([
    ["Exported", new Date().toISOString()],
    ["Exported by", user.fullName],
    ["Rows", rows.length],
    ["Data sources", "OpenStreetMap (© OpenStreetMap contributors, ODbL), organizations' own public websites, imported lists, manual entry."],
    ["Email status", "'published on website' = found on the organization's site, not tested for delivery. 'verified' = confirmed by a team member."],
    ["Not found", "The value was not available from the sources searched. Nothing was guessed."],
    ["Scores", "Scores measure fit with SmartSpace services, not buying intent."],
    ["Outreach", "Pitches are drafts. Check CASL consent before sending commercial email."],
  ]);
  about.getColumn(1).width = 18;
  about.getColumn(2).width = 110;
  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
});
