import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError, assertFeature } from "@/lib/api";
import { customFieldSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const GET = apiRoute(async () => {
  const ctx = await requireOrgApi();
  const fields = await prisma.customField.findMany({ where: { orgId: ctx.org.id }, orderBy: { name: "asc" } });
  return ok({ fields });
});

export const POST = apiRoute(async (req) => {
  const ctx = await requireOrgApi("org.settings");
  assertFeature(ctx, "custom_fields");
  const data = await readJson(req, customFieldSchema);
  const info = await clientInfo();
  const dup = await prisma.customField.findFirst({ where: { orgId: ctx.org.id, key: data.key } });
  if (dup) throw new ApiError(409, `The key "${data.key}" is already used by another custom field.`);
  if (data.type === "SELECT" && !data.options?.length) throw new ApiError(422, "Add at least one option for a select field.");
  const field = await prisma.customField.create({
    data: {
      orgId: ctx.org.id,
      name: data.name,
      key: data.key,
      type: data.type,
      options: data.type === "SELECT" ? data.options : [],
      required: data.required,
      isActive: data.isActive,
    },
  });
  await audit({ orgId: ctx.org.id, userId: ctx.user.id, actorEmail: ctx.user.email, action: "custom_field.created", entity: "CustomField", entityId: field.id, meta: { name: field.name, key: field.key }, ip: info.ip });
  return ok({ ok: true, field }, 201);
});
