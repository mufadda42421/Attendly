import type { OrgType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError } from "@/lib/api";
import { personCreateSchema } from "@/lib/validation";
import { hashPassword } from "@/lib/auth";
import { assertWithinLimit } from "@/lib/org";
import { audit } from "@/lib/audit";
import { CODE_PREFIX } from "@/lib/demo";
import { toDateOnly } from "@/lib/utils";

async function nextPersonCode(orgId: string, type: OrgType) {
  const prefix = CODE_PREFIX[type] ?? "MEM";
  const count = await prisma.person.count({ where: { orgId } });
  for (let i = count + 1; i < count + 500; i++) {
    const code = `${prefix}-${1000 + i}`;
    const exists = await prisma.person.findFirst({ where: { orgId, code }, select: { id: true } });
    if (!exists) return code;
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase()}`;
}

export const GET = apiRoute(async (req) => {
  const ctx = await requireOrgApi("people.view");
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const groupId = url.searchParams.get("groupId");
  const status = url.searchParams.get("status");
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(url.searchParams.get("pageSize") ?? 20) || 20));

  const where: Prisma.PersonWhereInput = {
    orgId: ctx.org.id,
    ...(status === "ACTIVE" || status === "INACTIVE" ? { status } : {}),
    ...(groupId === "none" ? { groups: { none: {} } } : groupId ? { groups: { some: { groupId } } } : {}),
    ...(q
      ? {
          OR: [
            { fullName: { contains: q, mode: "insensitive" } },
            { code: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
            { phone: { contains: q, mode: "insensitive" } },
            { designation: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, items] = await Promise.all([
    prisma.person.count({ where }),
    prisma.person.findMany({
      where,
      include: { groups: { include: { group: { select: { id: true, name: true } } } } },
      orderBy: [{ fullName: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return ok({
    items: items.map((p) => ({
      id: p.id,
      code: p.code,
      fullName: p.fullName,
      email: p.email,
      phone: p.phone,
      designation: p.designation,
      department: p.department,
      status: p.status,
      joiningDate: p.joiningDate ? p.joiningDate.toISOString().slice(0, 10) : null,
      hasPin: Boolean(p.pinHash),
      groups: p.groups.map((g) => ({ id: g.group.id, name: g.group.name, isPrimary: g.isPrimary })),
    })),
    total,
    page,
    pageSize,
  });
});

export const POST = apiRoute(async (req) => {
  const ctx = await requireOrgApi("people.create");
  const data = await readJson(req, personCreateSchema);
  const info = await clientInfo();

  await assertWithinLimit(ctx, "people", await ctx.count.people());

  const groupIds = Array.from(new Set(data.groupIds ?? []));
  if (groupIds.length) {
    const validGroups = await prisma.group.count({ where: { orgId: ctx.org.id, id: { in: groupIds } } });
    if (validGroups !== groupIds.length) throw new ApiError(422, "One or more selected groups do not exist.");
  }

  let code = (data.code ?? "").trim().toUpperCase();
  if (!code) code = await nextPersonCode(ctx.org.id, ctx.org.type);
  const dup = await prisma.person.findFirst({ where: { orgId: ctx.org.id, code }, select: { id: true } });
  if (dup) throw new ApiError(409, `ID "${code}" is already used by another person.`);

  const primary = data.primaryGroupId && groupIds.includes(data.primaryGroupId) ? data.primaryGroupId : groupIds[0] ?? null;

  const person = await prisma.person.create({
    data: {
      orgId: ctx.org.id,
      code,
      fullName: data.fullName,
      email: data.email || null,
      phone: data.phone || null,
      avatarUrl: data.avatarUrl || null,
      designation: data.designation || null,
      department: data.department || null,
      joiningDate: data.joiningDate ? toDateOnly(data.joiningDate) : null,
      status: data.status ?? "ACTIVE",
      pinHash: data.pin ? await hashPassword(data.pin) : null,
      customData: (data.customData ?? {}) as object,
      groups: groupIds.length ? { create: groupIds.map((groupId) => ({ groupId, isPrimary: groupId === primary })) } : undefined,
    },
    include: { groups: { include: { group: { select: { id: true, name: true } } } } },
  });

  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "person.created",
    entity: "Person",
    entityId: person.id,
    meta: { code, fullName: person.fullName },
    ip: info.ip,
  });

  return ok({ ok: true, person: { id: person.id, code: person.code, fullName: person.fullName } }, 201);
});
