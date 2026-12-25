import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError, assertFeature } from "@/lib/api";
import { shiftSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const GET = apiRoute(async () => {
  const ctx = await requireOrgApi();
  const shifts = await prisma.shift.findMany({ where: { orgId: ctx.org.id }, orderBy: { name: "asc" } });
  return ok({ shifts });
});

export const POST = apiRoute(async (req) => {
  const ctx = await requireOrgApi("shifts.manage");
  assertFeature(ctx, "shifts_scheduling");
  const data = await readJson(req, shiftSchema);
  const info = await clientInfo();
  const dup = await prisma.shift.findFirst({ where: { orgId: ctx.org.id, name: data.name } });
  if (dup) throw new ApiError(409, "A shift with this name already exists.");
  const shift = await prisma.shift.create({
    data: {
      orgId: ctx.org.id,
      name: data.name,
      startTime: data.startTime,
      endTime: data.endTime,
      breakMinutes: data.breakMinutes,
      graceMinutes: data.graceMinutes,
      workDays: Array.from(new Set(data.workDays)).sort(),
      color: data.color,
      isActive: data.isActive,
    },
  });
  await audit({ orgId: ctx.org.id, userId: ctx.user.id, actorEmail: ctx.user.email, action: "shift.created", entity: "Shift", entityId: shift.id, meta: { name: shift.name }, ip: info.ip });
  return ok({ ok: true, shift }, 201);
});
