import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError, assertFeature } from "@/lib/api";
import { leaveTypeSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const PATCH = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("leave.manage");
  assertFeature(ctx, "leave_management");
  const { id } = await params;
  const data = await readJson(req, leaveTypeSchema.partial());
  const info = await clientInfo();
  const type = await prisma.leaveType.findFirst({ where: { id, orgId: ctx.org.id } });
  if (!type) throw new ApiError(404, "Leave type not found.");
  if (data.code || data.name) {
    const dup = await prisma.leaveType.findFirst({
      where: {
        orgId: ctx.org.id,
        NOT: { id: type.id },
        OR: [...(data.code ? [{ code: data.code }] : []), ...(data.name ? [{ name: data.name }] : [])],
      },
    });
    if (dup) throw new ApiError(409, "Another leave type already uses this name or code.");
  }
  const updated = await prisma.leaveType.update({
    where: { id: type.id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.code !== undefined ? { code: data.code } : {}),
      ...(data.color !== undefined ? { color: data.color } : {}),
      ...(data.annualAllowance !== undefined ? { annualAllowance: data.annualAllowance } : {}),
      ...(data.isPaid !== undefined ? { isPaid: data.isPaid } : {}),
      ...(data.requiresApproval !== undefined ? { requiresApproval: data.requiresApproval } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
    },
  });
  await audit({ orgId: ctx.org.id, userId: ctx.user.id, actorEmail: ctx.user.email, action: "leave_type.updated", entity: "LeaveType", entityId: type.id, meta: { name: updated.name }, ip: info.ip });
  return ok({ ok: true, type: updated });
});

export const DELETE = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("leave.manage");
  const { id } = await params;
  const info = await clientInfo();
  const type = await prisma.leaveType.findFirst({ where: { id, orgId: ctx.org.id }, include: { _count: { select: { requests: true } } } });
  if (!type) throw new ApiError(404, "Leave type not found.");
  if (type._count.requests > 0) {
    throw new ApiError(409, "This leave type is used by existing requests. Deactivate it instead of deleting it.");
  }
  await prisma.leaveType.delete({ where: { id: type.id } });
  await audit({ orgId: ctx.org.id, userId: ctx.user.id, actorEmail: ctx.user.email, action: "leave_type.deleted", entity: "LeaveType", entityId: type.id, meta: { name: type.name }, ip: info.ip });
  return ok({ ok: true });
});
