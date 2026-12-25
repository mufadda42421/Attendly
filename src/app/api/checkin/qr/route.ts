import { apiRoute, ok, readJson, clientInfo, ApiError } from "@/lib/api";
import { qrCheckinSchema } from "@/lib/validation";
import { AttendanceRuleError } from "@/lib/attendance";
import { qrCheckin } from "@/lib/checkin";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";

export const POST = apiRoute(async (req) => {
  const info = await clientInfo();
  const ipLimit = rateLimit(`checkin:qr:ip:${info.ip}`, 60, 60 * 1000);
  if (!ipLimit.ok) throw new ApiError(429, "Too many check-in attempts. Wait a minute and try again.");
  const data = await readJson(req, qrCheckinSchema);
  const keyLimit = rateLimit(`checkin:qr:${data.token.slice(0, 12)}:${data.personCode.toUpperCase()}`, 8, 5 * 60 * 1000);
  if (!keyLimit.ok) throw new ApiError(429, "Too many attempts for this ID. Try again in a few minutes.");

  try {
    const result = await qrCheckin(data);
    await audit({
      orgId: result.orgId,
      action: "attendance.qr_checkin",
      entity: "Person",
      meta: { personCode: result.personCode, status: result.status },
      ip: info.ip,
      userAgent: info.userAgent,
    });
    return ok(result);
  } catch (e) {
    if (e instanceof AttendanceRuleError) {
      const status = e.code === "ALREADY_CHECKED_IN" ? 409 : e.code === "SESSION_CLOSED" ? 410 : e.code === "GEOFENCE" ? 422 : 400;
      throw new ApiError(status, e.message, { code: e.code }, e.code);
    }
    throw e;
  }
});
