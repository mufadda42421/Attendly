import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError } from "@/lib/api";
import { memberUpdateSchema } from "@/lib/validation";
import { PERMISSIONS } from "@/lib/rbac";
import { assertWithinLimit } from "@/lib/org";
import { audit } from "@/lib/audit";

export const PATCH = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("org.members");
  const { id } = await params;
  const data = await readJson(req, memberUpdateSchema);
  const info = await clientInfo();

  const target = await prisma.membership.findFirst({ where: { id, orgId: ctx.org.id } });
  if (!target) throw new ApiError(404, "Member not found.");

  const actorIsOwner = ctx.membership.role === "OWNER";
  if (target.role === "OWNER" && (data.role !== undefined || data.status !== undefined || data.personId !== undefined)) {
    throw new ApiError(403, "The organization owner cannot be changed here.", undefined, "FORBIDDEN");
  }
  if (!actorIsOwner && target.role === "ADMIN") {
    throw new ApiError(403, "Only the owner can change an admin.", undefined, "FORBIDDEN");
  }
  if (data.role === "OWNER") throw new ApiError(403, "Ownership transfer is not supported from this screen.", undefined, "FORBIDDEN");
  if (data.role === "ADMIN" && !actorIsOwner) {
    throw new ApiError(403, "Only the owner can grant admin access.", undefined, "FORBIDDEN");
  }
  if (target.userId === ctx.user.id && data.status === "SUSPENDED") {
    throw new ApiError(400, "You cannot suspend your own access.");
  }
  if (data.role === "ADMIN" && target.role !== "ADMIN") {
    await assertWithinLimit(ctx, "admins", await ctx.count.admins());
  }
  if (data.permissions) {
    const valid = new Set<string>(PERMISSIONS);
    const invalid = data.permissions.filter((p) => !valid.has(p));
    if (invalid.length) throw new ApiError(422, `Unknown permissions: ${invalid.join(", ")}`);
  }
  if (data.personId) {
    const person = await prisma.person.findFirst({ where: { id: data.personId, orgId: ctx.org.id }, select: { id: true } });
    if (!person) throw new ApiError(422, "Linked person profile not found.");
  }

  const updated = await prisma.membership.update({
    where: { id: target.id },
    data: {
      ...(data.role !== undefined ? { role: data.role } : {}),
      ...(data.status !== undefined ? { status: data.status } : {}),
      ...(data.personId !== undefined ? { personId: data.personId || null } : {}),
      ...(data.permissions !== undefined ? { permissions: Array.from(new Set(data.permissions)) } : {}),
    },
  });

  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "member.updated",
    entity: "Membership",
    entityId: target.id,
    meta: { changes: data },
    ip: info.ip,
  });

  return ok({ ok: true, member: { id: updated.id, role: updated.role, status: updated.status } });
});

export const DELETE = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("org.members");
  const { id } = await params;
  const info = await clientInfo();
  const target = await prisma.membership.findFirst({ where: { id, orgId: ctx.org.id } });
  if (!target) throw new ApiError(404, "Member not found.");
  if (target.role === "OWNER") throw new ApiError(403, "The organization owner cannot be removed.", undefined, "FORBIDDEN");
  if (ctx.membership.role !== "OWNER" && target.role === "ADMIN") {
    throw new ApiError(403, "Only the owner can remove an admin.", undefined, "FORBIDDEN");
  }
  await prisma.membership.delete({ where: { id: target.id } });
  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "member.removed",
    entity: "Membership",
    entityId: target.id,
    meta: { email: target.invitedEmail, role: target.role },
    ip: info.ip,
  });
  return ok({ ok: true });
});
