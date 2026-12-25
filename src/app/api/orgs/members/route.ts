import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError } from "@/lib/api";
import { memberAddSchema } from "@/lib/validation";
import { assertWithinLimit } from "@/lib/org";
import { audit } from "@/lib/audit";

export const GET = apiRoute(async () => {
  const ctx = await requireOrgApi("org.members");
  const members = await prisma.membership.findMany({
    where: { orgId: ctx.org.id },
    include: {
      user: { select: { id: true, name: true, email: true } },
      person: { select: { id: true, fullName: true, code: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  return ok({ members });
});

export const POST = apiRoute(async (req) => {
  const ctx = await requireOrgApi("org.members");
  const data = await readJson(req, memberAddSchema);
  const info = await clientInfo();

  if ((data.role === "ADMIN" || data.role === "MANAGER" || data.role === "HR_MANAGER") && ctx.membership.role !== "OWNER" && ctx.membership.role !== "ADMIN") {
    throw new ApiError(403, "Only owners and admins can add this role.", undefined, "FORBIDDEN");
  }
  if (data.role === "ADMIN" && ctx.membership.role !== "OWNER") {
    throw new ApiError(403, "Only the organization owner can add another admin.", undefined, "FORBIDDEN");
  }

  const existingUser = await prisma.user.findUnique({ where: { email: data.email } });
  const memberCount = await ctx.count.members();
  await assertWithinLimit(ctx, "members", memberCount);
  if (data.role === "ADMIN") {
    await assertWithinLimit(ctx, "admins", await ctx.count.admins());
  }

  const dup = await prisma.membership.findFirst({
    where: { orgId: ctx.org.id, OR: [{ userId: existingUser?.id ?? "__none__" }, { invitedEmail: data.email, status: "INVITED" }] },
  });
  if (dup) throw new ApiError(409, "This person is already a member or has a pending invitation.");

  if (data.personId) {
    const person = await prisma.person.findFirst({ where: { id: data.personId, orgId: ctx.org.id }, select: { id: true } });
    if (!person) throw new ApiError(422, "Linked person profile not found in this organization.");
  }

  const membership = await prisma.membership.create({
    data: {
      orgId: ctx.org.id,
      userId: existingUser?.id ?? null,
      invitedEmail: existingUser ? null : data.email,
      invitedName: existingUser ? null : data.name,
      role: data.role,
      status: existingUser ? "ACTIVE" : "INVITED",
      personId: data.personId ?? null,
    },
  });

  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: existingUser ? "member.added" : "member.invited",
    entity: "Membership",
    entityId: membership.id,
    meta: { email: data.email, role: data.role },
    ip: info.ip,
  });

  return ok(
    {
      ok: true,
      id: membership.id,
      invited: !existingUser,
      message: existingUser
        ? `${data.name} now has access as ${data.role.replace(/_/g, " ").toLowerCase()}.`
        : `Invitation created. ${data.name} can sign up with ${data.email} to join.`,
    },
    201,
  );
});
