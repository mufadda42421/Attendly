import { prisma } from "@/lib/prisma";
import { apiRoute, ok, requireOrgApi, clientInfo, ApiError } from "@/lib/api";
import { audit } from "@/lib/audit";

export const DELETE = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("holidays.manage");
  const { id } = await params;
  const info = await clientInfo();
  const holiday = await prisma.holiday.findFirst({ where: { id, orgId: ctx.org.id } });
  if (!holiday) throw new ApiError(404, "Holiday not found.");
  await prisma.holiday.delete({ where: { id: holiday.id } });
  await audit({ orgId: ctx.org.id, userId: ctx.user.id, actorEmail: ctx.user.email, action: "holiday.deleted", entity: "Holiday", entityId: holiday.id, meta: { name: holiday.name }, ip: info.ip });
  return ok({ ok: true });
});
