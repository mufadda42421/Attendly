import "server-only";
import ExcelJS from "exceljs";

export interface ParsedSheet {
  headers: string[];
  rows: Record<string, string>[];
  rowCount: number;
}

/** Minimal RFC 4180 CSV parser (quotes, escaped quotes, CRLF, BOM). */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch === "\r") {
      // ignore, handled by \n
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

function matrixToSheet(matrix: string[][]): ParsedSheet {
  if (!matrix.length) return { headers: [], rows: [], rowCount: 0 };
  const headers = matrix[0].map((h) => h.trim());
  const keys = headers.map(normalizeHeader);
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const r = matrix[i];
    if (!r.some((c) => c.trim() !== "")) continue;
    const obj: Record<string, string> = {};
    keys.forEach((k, idx) => {
      if (k) obj[k] = (r[idx] ?? "").trim();
    });
    rows.push(obj);
  }
  return { headers, rows, rowCount: rows.length };
}

function cellToString(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((t) => t.text).join("").trim();
    if ("text" in v && typeof v.text === "string") return v.text.trim();
    if ("result" in v) return String(v.result ?? "").trim();
    if ("hyperlink" in v) return String(v.text ?? v.hyperlink ?? "").trim();
    return "";
  }
  return String(v).trim();
}

/** Parse an uploaded CSV or Excel (.xlsx) file into rows keyed by normalized headers. */
export async function parseSpreadsheet(fileName: string, buffer: Buffer): Promise<ParsedSheet> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    return matrixToSheet(parseCsv(buffer.toString("utf8")));
  }
  if (lower.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    if (!ws) return { headers: [], rows: [], rowCount: 0 };
    const matrix: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const values: string[] = [];
      const count = Math.max(row.cellCount, 1);
      for (let c = 1; c <= count; c++) values.push(cellToString(row.getCell(c).value));
      matrix.push(values);
    });
    return matrixToSheet(matrix);
  }
  if (lower.endsWith(".xls")) {
    throw new Error("Old .xls files are not supported. Save the file as .xlsx or .csv and try again.");
  }
  throw new Error("Unsupported file type. Upload a .csv or .xlsx file.");
}

export interface ExportSheet {
  name: string;
  columns: { key: string; label: string }[];
  rows: Record<string, unknown>[];
}

/** Build an .xlsx workbook with one or more sheets and return it as a Buffer. */
export async function buildXlsx(sheets: ExportSheet[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Attendly";
  wb.created = new Date();
  for (const sheet of sheets) {
    const ws = wb.addWorksheet(sheet.name.slice(0, 31) || "Sheet1", { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = sheet.columns.map((c) => ({
      header: c.label,
      key: c.key,
      width: Math.min(40, Math.max(12, c.label.length + 6, ...sheet.rows.slice(0, 50).map((r) => String(r[c.key] ?? "").length + 2))),
    }));
    const headerRow = ws.getRow(1);
    headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
    headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF16A34A" } };
    headerRow.alignment = { vertical: "middle" };
    headerRow.height = 20;
    for (const r of sheet.rows) {
      const values: Record<string, unknown> = {};
      for (const c of sheet.columns) {
        const v = r[c.key];
        values[c.key] = v == null ? "" : v;
      }
      ws.addRow(values);
    }
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: Math.max(1, sheet.columns.length) } };
  }
  const data = await wb.xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}

export function xlsxResponseHeaders(fileName: string) {
  return {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="${fileName}"`,
    "Cache-Control": "no-store",
  };
}

export function csvResponseHeaders(fileName: string) {
  return {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${fileName}"`,
    "Cache-Control": "no-store",
  };
}

export function safeFileName(input: string): string {
  return input.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").slice(0, 80) || "attendly-export";
}
