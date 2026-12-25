import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError } from "@/lib/api";
import { groupSchema } from "@/lib/validation";
import { assertWithinLimit } from "@/lib/org";
import { audit } from "@/lib/audit";

export const GET = apiRoute(async () => {
  const ctx = await requireOrgApi("groups.view");
  const groups = await prisma.group.findMany({
    where: { orgId: ctx.org.id },
    include: {
      _count: { select: { members: true, admins: true } },
      parent: { select: { id: true, name: true } },
    },
    orderBy: { name: "asc" },
  });
  return ok({ groups });
});

export const POST = apiRoute(async (req) => {
  const ctx = await requireOrgApi("groups.manage");
  const data = await readJson(req, groupSchema);
  const info = await clientInfo();

  await assertWithinLimit(ctx, "groups", await ctx.count.groups());
  if (data.parentId) {
    const parent = await prisma.group.findFirst({ where: { id: data.parentId, orgId: ctx.org.id }, select: { id: true } });
    if (!parent) throw new ApiError(422, "Parent group not found.");
  }
  const adminIds = Array.from(new Set(data.adminMembershipIds ?? []));
  if (adminIds.length) {
    const valid = await prisma.membership.count({ where: { orgId: ctx.org.id, id: { in: adminIds } } });
    if (valid !== adminIds.length) throw new ApiError(422, "One or more selected administrators are invalid.");
  }

  const group = await prisma.group.create({
    data: {
      orgId: ctx.org.id,
      name: data.name,
      code: data.code || null,
      type: data.type || "group",
      description: data.description || null,
      parentId: data.parentId || null,
      rules: (data.rules ?? {}) as object,
      latitude: data.latitude ?? null,
      longitude: data.longitude ?? null,
      radiusMeters: data.radiusMeters ?? null,
      isActive: data.isActive ?? true,
      admins: adminIds.length ? { create: adminIds.map((membershipId) => ({ membershipId })) } : undefined,
    },
  });
  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "group.created",
    entity: "Group",
    entityId: group.id,
    meta: { name: group.name },
    ip: info.ip,
  });
  return ok({ ok: true, group: { id: group.id, name: group.name } }, 201);
});
