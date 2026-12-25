import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError } from "@/lib/api";
import { personUpdateSchema } from "@/lib/validation";
import { hashPassword } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { toDateOnly } from "@/lib/utils";

export const GET = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("people.view");
  const { id } = await params;
  const person = await prisma.person.findFirst({
    where: { id, orgId: ctx.org.id },
    include: { groups: { include: { group: { select: { id: true, name: true, type: true } } } } },
  });
  if (!person) throw new ApiError(404, "Person not found.");
  return ok({ person: { ...person, pinHash: undefined, hasPin: Boolean(person.pinHash) } });
});

export const PATCH = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("people.update");
  const { id } = await params;
  const data = await readJson(req, personUpdateSchema);
  const info = await clientInfo();

  const existing = await prisma.person.findFirst({ where: { id, orgId: ctx.org.id } });
  if (!existing) throw new ApiError(404, "Person not found.");

  const update: Prisma.PersonUpdateInput = {};
  const changed: string[] = [];
  const set = <K extends keyof typeof data>(key: K, apply: () => void) => {
    if (data[key] !== undefined) {
      apply();
      changed.push(String(key));
    }
  };

  set("fullName", () => (update.fullName = data.fullName));
  set("email", () => (update.email = data.email || null));
  set("phone", () => (update.phone = data.phone || null));
  set("avatarUrl", () => (update.avatarUrl = data.avatarUrl || null));
  set("designation", () => (update.designation = data.designation || null));
  set("department", () => (update.department = data.department || null));
  set("joiningDate", () => (update.joiningDate = data.joiningDate ? toDateOnly(data.joiningDate) : null));
  set("status", () => (update.status = data.status));
  set("customData", () => (update.customData = (data.customData ?? {}) as object));
  if (data.code !== undefined) {
    const code = data.code.trim().toUpperCase();
    if (code && code !== existing.code) {
      const dup = await prisma.person.findFirst({ where: { orgId: ctx.org.id, code, NOT: { id: existing.id } }, select: { id: true } });
      if (dup) throw new ApiError(409, `ID "${code}" is already used by another person.`);
      update.code = code;
      changed.push("code");
    }
  }
  if (data.pin !== undefined) {
    update.pinHash = data.pin ? await hashPassword(data.pin) : null;
    changed.push("pin");
  }

  if (data.groupIds !== undefined) {
    const groupIds = Array.from(new Set(data.groupIds));
    if (groupIds.length) {
      const validGroups = await prisma.group.count({ where: { orgId: ctx.org.id, id: { in: groupIds } } });
      if (validGroups !== groupIds.length) throw new ApiError(422, "One or more selected groups do not exist.");
    }
    const primary = data.primaryGroupId && groupIds.includes(data.primaryGroupId) ? data.primaryGroupId : groupIds[0] ?? null;
    update.groups = {
      deleteMany: {},
      create: groupIds.map((groupId) => ({ groupId, isPrimary: groupId === primary })),
    };
    changed.push("groups");
  }

  await prisma.person.update({ where: { id: existing.id }, data: update });

  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "person.updated",
    entity: "Person",
    entityId: existing.id,
    meta: { changed },
    ip: info.ip,
  });

  return ok({ ok: true });
});

export const DELETE = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("people.delete");
  const { id } = await params;
  const info = await clientInfo();
  const existing = await prisma.person.findFirst({ where: { id, orgId: ctx.org.id } });
  if (!existing) throw new ApiError(404, "Person not found.");
  await prisma.person.delete({ where: { id: existing.id } });
  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "person.deleted",
    entity: "Person",
    entityId: existing.id,
    meta: { code: existing.code, fullName: existing.fullName },
    ip: info.ip,
  });
  return ok({ ok: true });
});
