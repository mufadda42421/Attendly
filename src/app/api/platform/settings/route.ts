import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, clientInfo } from "@/lib/api";
import { platformSettingsSchema } from "@/lib/validation";
import { requirePlatformAdminApi } from "@/lib/platform";
import { audit } from "@/lib/audit";

export const PUT = apiRoute(async (req) => {
  const admin = await requirePlatformAdminApi();
  const data = await readJson(req, platformSettingsSchema);
  const info = await clientInfo();
  const current = await prisma.platformSetting.findUnique({ where: { key: data.key } });
  const merged = { ...((current?.value ?? {}) as Record<string, unknown>), ...data.value };
  await prisma.platformSetting.upsert({
    where: { key: data.key },
    create: { key: data.key, value: merged as object },
    update: { value: merged as object },
  });
  await audit({
    userId: admin.id,
    actorEmail: admin.email,
    action: "platform.settings_updated",
    entity: "PlatformSetting",
    entityId: data.key,
    meta: { keys: Object.keys(data.value) },
    ip: info.ip,
  });
  return ok({ ok: true });
});
