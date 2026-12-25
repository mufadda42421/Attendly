import { apiRoute, ok, readJson, requireOrgApi, ApiError } from "@/lib/api";
import { selfActionSchema } from "@/lib/validation";
import { AttendanceRuleError } from "@/lib/attendance";
import { getMyAttendanceState, selfAttendanceAction } from "@/lib/checkin";

export const GET = apiRoute(async () => {
  const ctx = await requireOrgApi();
  const state = await getMyAttendanceState(ctx);
  return ok({ state });
});

export const POST = apiRoute(async (req) => {
  const ctx = await requireOrgApi();
  const data = await readJson(req, selfActionSchema);
  try {
    await selfAttendanceAction(ctx, data);
  } catch (e) {
    if (e instanceof AttendanceRuleError) {
      const status = e.code === "GEOFENCE" ? 422 : e.code === "SESSION_CLOSED" || e.code === "INACTIVE" ? 403 : 409;
      throw new ApiError(status, e.message, { code: e.code }, e.code);
    }
    throw e;
  }
  const state = await getMyAttendanceState(ctx);
  return ok({ ok: true, state });
});
