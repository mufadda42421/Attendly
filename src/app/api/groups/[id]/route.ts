import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError } from "@/lib/api";
import { groupSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const PATCH = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("groups.manage");
  const { id } = await params;
  const data = await readJson(req, groupSchema.partial());
  const info = await clientInfo();

  const existing = await prisma.group.findFirst({ where: { id, orgId: ctx.org.id } });
  if (!existing) throw new ApiError(404, "Group not found.");
  if (data.parentId) {
    if (data.parentId === id) throw new ApiError(422, "A group cannot be its own parent.");
    const parent = await prisma.group.findFirst({ where: { id: data.parentId, orgId: ctx.org.id }, select: { id: true } });
    if (!parent) throw new ApiError(422, "Parent group not found.");
  }

  let adminsUpdate: { deleteMany: object; create: { membershipId: string }[] } | undefined;
  if (data.adminMembershipIds !== undefined) {
    const adminIds = Array.from(new Set(data.adminMembershipIds));
    if (adminIds.length) {
      const valid = await prisma.membership.count({ where: { orgId: ctx.org.id, id: { in: adminIds } } });
      if (valid !== adminIds.length) throw new ApiError(422, "One or more selected administrators are invalid.");
    }
    adminsUpdate = { deleteMany: {}, create: adminIds.map((membershipId) => ({ membershipId })) };
  }

  const group = await prisma.group.update({
    where: { id: existing.id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.code !== undefined ? { code: data.code || null } : {}),
      ...(data.type !== undefined ? { type: data.type || "group" } : {}),
      ...(data.description !== undefined ? { description: data.description || null } : {}),
      ...(data.parentId !== undefined ? { parentId: data.parentId || null } : {}),
      ...(data.rules !== undefined ? { rules: data.rules as object } : {}),
      ...(data.latitude !== undefined ? { latitude: data.latitude ?? null } : {}),
      ...(data.longitude !== undefined ? { longitude: data.longitude ?? null } : {}),
      ...(data.radiusMeters !== undefined ? { radiusMeters: data.radiusMeters ?? null } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      ...(adminsUpdate ? { admins: adminsUpdate } : {}),
    },
  });

  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "group.updated",
    entity: "Group",
    entityId: group.id,
    meta: { name: group.name },
    ip: info.ip,
  });
  return ok({ ok: true });
});

export const DELETE = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("groups.manage");
  const { id } = await params;
  const info = await clientInfo();
  const existing = await prisma.group.findFirst({ where: { id, orgId: ctx.org.id } });
  if (!existing) throw new ApiError(404, "Group not found.");
  await prisma.group.delete({ where: { id: existing.id } });
  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "group.deleted",
    entity: "Group",
    entityId: existing.id,
    meta: { name: existing.name },
    ip: info.ip,
  });
  return ok({ ok: true });
});
