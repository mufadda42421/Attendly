import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, ApiError, clientInfo, assertFeature } from "@/lib/api";
import { selfPinSchema } from "@/lib/validation";
import { hashPassword } from "@/lib/auth";
import { audit } from "@/lib/audit";

/** Set or clear the signed-in person's attendance PIN. */
export const PATCH = apiRoute(async (req) => {
  const ctx = await requireOrgApi();
  assertFeature(ctx, "pin_attendance");
  if (!ctx.personId) throw new ApiError(400, "Your login is not linked to a person profile.");
  const data = await readJson(req, selfPinSchema);
  const min = ctx.settings.pinLength;
  if (data.pin && data.pin.length < min) throw new ApiError(422, `PIN must be at least ${min} digits.`);
  const person = await prisma.person.findFirst({ where: { id: ctx.personId, orgId: ctx.org.id }, select: { id: true } });
  if (!person) throw new ApiError(404, "Person profile not found.");
  await prisma.person.update({
    where: { id: person.id },
    data: { pinHash: data.pin ? await hashPassword(data.pin) : null },
  });
  const info = await clientInfo();
  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: data.pin ? "person.pin_set" : "person.pin_cleared",
    entity: "Person",
    entityId: person.id,
    ip: info.ip,
  });
  return ok({ ok: true, hasPin: Boolean(data.pin) });
});
