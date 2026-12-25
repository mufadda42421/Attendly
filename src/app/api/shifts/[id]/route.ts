import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError, assertFeature } from "@/lib/api";
import { shiftSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const PATCH = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("shifts.manage");
  assertFeature(ctx, "shifts_scheduling");
  const { id } = await params;
  const data = await readJson(req, shiftSchema.partial());
  const info = await clientInfo();
  const shift = await prisma.shift.findFirst({ where: { id, orgId: ctx.org.id } });
  if (!shift) throw new ApiError(404, "Shift not found.");
  if (data.name && data.name !== shift.name) {
    const dup = await prisma.shift.findFirst({ where: { orgId: ctx.org.id, name: data.name, NOT: { id: shift.id } } });
    if (dup) throw new ApiError(409, "A shift with this name already exists.");
  }
  const updated = await prisma.shift.update({
    where: { id: shift.id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.startTime !== undefined ? { startTime: data.startTime } : {}),
      ...(data.endTime !== undefined ? { endTime: data.endTime } : {}),
      ...(data.breakMinutes !== undefined ? { breakMinutes: data.breakMinutes } : {}),
      ...(data.graceMinutes !== undefined ? { graceMinutes: data.graceMinutes } : {}),
      ...(data.workDays !== undefined ? { workDays: Array.from(new Set(data.workDays)).sort() } : {}),
      ...(data.color !== undefined ? { color: data.color } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
    },
  });
  await audit({ orgId: ctx.org.id, userId: ctx.user.id, actorEmail: ctx.user.email, action: "shift.updated", entity: "Shift", entityId: shift.id, meta: { name: updated.name }, ip: info.ip });
  return ok({ ok: true, shift: updated });
});

export const DELETE = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("shifts.manage");
  const { id } = await params;
  const info = await clientInfo();
  const shift = await prisma.shift.findFirst({ where: { id, orgId: ctx.org.id }, include: { _count: { select: { assignments: true } } } });
  if (!shift) throw new ApiError(404, "Shift not found.");
  await prisma.shift.delete({ where: { id: shift.id } });
  await audit({ orgId: ctx.org.id, userId: ctx.user.id, actorEmail: ctx.user.email, action: "shift.deleted", entity: "Shift", entityId: shift.id, meta: { name: shift.name, removedAssignments: shift._count.assignments }, ip: info.ip });
  return ok({ ok: true });
});
