import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireUserApi } from "@/lib/api";

const schema = z.object({ id: z.string().optional(), all: z.boolean().optional() });

export const POST = apiRoute(async (req) => {
  const auth = await requireUserApi();
  const data = await readJson(req, schema);
  const now = new Date();
  if (data.all) {
    await prisma.notification.updateMany({ where: { userId: auth.userId, readAt: null }, data: { readAt: now } });
  } else if (data.id) {
    await prisma.notification.updateMany({ where: { id: data.id, userId: auth.userId, readAt: null }, data: { readAt: now } });
  }
  const unreadCount = await prisma.notification.count({ where: { userId: auth.userId, readAt: null } });
  return ok({ ok: true, unreadCount });
});
