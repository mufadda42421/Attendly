import { prisma } from "@/lib/prisma";
import { apiRoute, ok, requireUserApi } from "@/lib/api";

export const GET = apiRoute(async () => {
  const auth = await requireUserApi();
  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: auth.userId },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.notification.count({ where: { userId: auth.userId, readAt: null } }),
  ]);
  return ok({
    unreadCount,
    items: items.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      link: n.link,
      read: Boolean(n.readAt),
      createdAt: n.createdAt.toISOString(),
    })),
  });
});
