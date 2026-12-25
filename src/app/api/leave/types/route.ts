import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError, assertFeature } from "@/lib/api";
import { leaveTypeSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const GET = apiRoute(async () => {
  const ctx = await requireOrgApi(undefined, { feature: "leave_management" });
  const types = await prisma.leaveType.findMany({ where: { orgId: ctx.org.id }, orderBy: { name: "asc" } });
  return ok({ types });
});

export const POST = apiRoute(async (req) => {
  const ctx = await requireOrgApi("leave.manage");
  assertFeature(ctx, "leave_management");
  const data = await readJson(req, leaveTypeSchema);
  const info = await clientInfo();

  const dup = await prisma.leaveType.findFirst({ where: { orgId: ctx.org.id, OR: [{ code: data.code }, { name: data.name }] } });
  if (dup) throw new ApiError(409, "A leave type with this name or code already exists.");

  const type = await prisma.leaveType.create({
    data: {
      orgId: ctx.org.id,
      name: data.name,
      code: data.code,
      color: data.color,
      annualAllowance: data.annualAllowance,
      isPaid: data.isPaid,
      requiresApproval: data.requiresApproval,
      isActive: data.isActive,
    },
  });
  await audit({ orgId: ctx.org.id, userId: ctx.user.id, actorEmail: ctx.user.email, action: "leave_type.created", entity: "LeaveType", entityId: type.id, meta: { name: type.name }, ip: info.ip });
  return ok({ ok: true, type }, 201);
});
