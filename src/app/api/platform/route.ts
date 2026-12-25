import { apiRoute, ok } from "@/lib/api";
import { requirePlatformAdminApi } from "@/lib/platform";
import { getPlatformData } from "@/lib/platform";

export const GET = apiRoute(async () => {
  await requirePlatformAdminApi();
  const data = await getPlatformData();
  return ok(data);
});