import { apiRoute, ok, requireOrgApi } from "@/lib/api";
import { getDashboardData } from "@/lib/reports";

export const GET = apiRoute(async () => {
  const ctx = await requireOrgApi("reports.view");
  const data = await getDashboardData(ctx);
  return ok(data);
});