import { apiRoute, requireOrgApi, assertFeature, ApiError } from "@/lib/api";
import { getReport, REPORT_TYPES, type ReportType } from "@/lib/reports";
import { buildXlsx, csvResponseHeaders, safeFileName, xlsxResponseHeaders } from "@/lib/import-export";
import { addDays, localDateKey, toCsv, toDateOnly } from "@/lib/utils";

export const GET = apiRoute(async (req) => {
  const ctx = await requireOrgApi("reports.view");
  assertFeature(ctx, "exports");

  const url = new URL(req.url);
  const typeRaw = url.searchParams.get("type") ?? "daily";
  if (!REPORT_TYPES.some((t) => t.value === typeRaw)) throw new ApiError(422, "Unknown report type.");
  const type = typeRaw as ReportType;
  const today = toDateOnly(localDateKey());
  const from = toDateOnly(url.searchParams.get("from") || localDateKey(addDays(today, -29)));
  const to = toDateOnly(url.searchParams.get("to") || localDateKey(today));
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new ApiError(422, "Invalid date range.");
  if (from.getTime() > to.getTime()) throw new ApiError(422, "The start date must be before the end date.");
  const groupId = url.searchParams.get("groupId") || null;
  const personId = url.searchParams.get("personId") || null;

  const report = await getReport({ orgId: ctx.org.id, type, from, to, groupId, personId });
  const columns = report.columns.map((c) => ({ key: c.key, label: c.label }));
  const fileName = safeFileName(`attendly-${type}-${localDateKey(from)}-to-${localDateKey(to)}`);

  if (url.searchParams.get("format") === "xlsx") {
    const buffer = await buildXlsx([{ name: type, columns, rows: report.rows }]);
    return new Response(new Uint8Array(buffer), { headers: xlsxResponseHeaders(`${fileName}.xlsx`) });
  }
  const csv = toCsv(columns, report.rows);
  return new Response(csv, { headers: csvResponseHeaders(`${fileName}.csv`) });
});
