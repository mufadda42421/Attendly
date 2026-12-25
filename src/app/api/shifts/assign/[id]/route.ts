import { prisma } from "@/lib/prisma";
import { apiRoute, ok, requireOrgApi, clientInfo, ApiError } from "@/lib/api";
import { audit } from "@/lib/audit";

export const DELETE = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("shifts.manage");
  const { id } = await params;
  const info = await clientInfo();
  const assignment = await prisma.shiftAssignment.findFirst({ where: { id, orgId: ctx.org.id } });
  if (!assignment) throw new ApiError(404, "Assignment not found.");
  await prisma.shiftAssignment.delete({ where: { id: assignment.id } });
  await audit({ orgId: ctx.org.id, userId: ctx.user.id, actorEmail: ctx.user.email, action: "shift.unassigned", entity: "ShiftAssignment", entityId: assignment.id, ip: info.ip });
  return ok({ ok: true });
});
