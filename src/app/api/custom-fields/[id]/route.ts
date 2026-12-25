import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError, assertFeature } from "@/lib/api";
import { customFieldSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const PATCH = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("org.settings");
  assertFeature(ctx, "custom_fields");
  const { id } = await params;
  const data = await readJson(req, customFieldSchema.partial());
  const info = await clientInfo();
  const field = await prisma.customField.findFirst({ where: { id, orgId: ctx.org.id } });
  if (!field) throw new ApiError(404, "Custom field not found.");
  if (data.key && data.key !== field.key) {
    const dup = await prisma.customField.findFirst({ where: { orgId: ctx.org.id, key: data.key, NOT: { id: field.id } } });
    if (dup) throw new ApiError(409, `The key "${data.key}" is already in use.`);
  }
  const updated = await prisma.customField.update({
    where: { id: field.id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.key !== undefined ? { key: data.key } : {}),
      ...(data.type !== undefined ? { type: data.type } : {}),
      ...(data.options !== undefined ? { options: data.options } : {}),
      ...(data.required !== undefined ? { required: data.required } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
    },
  });
  await audit({ orgId: ctx.org.id, userId: ctx.user.id, actorEmail: ctx.user.email, action: "custom_field.updated", entity: "CustomField", entityId: field.id, meta: { name: updated.name }, ip: info.ip });
  return ok({ ok: true, field: updated });
});

export const DELETE = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("org.settings");
  const { id } = await params;
  const info = await clientInfo();
  const field = await prisma.customField.findFirst({ where: { id, orgId: ctx.org.id } });
  if (!field) throw new ApiError(404, "Custom field not found.");
  await prisma.customField.delete({ where: { id: field.id } });
  await audit({ orgId: ctx.org.id, userId: ctx.user.id, actorEmail: ctx.user.email, action: "custom_field.deleted", entity: "CustomField", entityId: field.id, meta: { name: field.name }, ip: info.ip });
  return ok({ ok: true });
});
