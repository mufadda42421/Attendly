import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireUserApi, clientInfo } from "@/lib/api";
import { profileSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const PATCH = apiRoute(async (req) => {
  const auth = await requireUserApi();
  const data = await readJson(req, profileSchema);
  const user = await prisma.user.update({
    where: { id: auth.userId },
    data: { name: data.name, avatarUrl: data.avatarUrl ? data.avatarUrl : null },
  });
  const info = await clientInfo();
  await audit({ userId: user.id, actorEmail: user.email, action: "auth.profile_updated", entity: "User", entityId: user.id, ip: info.ip });
  return ok({ user: { id: user.id, name: user.name, email: user.email, avatarUrl: user.avatarUrl } });
});
