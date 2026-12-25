import "server-only";
import { prisma } from "./prisma";
import { getAuth } from "./auth";
import { ApiError } from "./api";

export async function getPlatformAdmin() {
  const auth = await getAuth();
  if (!auth) return null;
  if (!auth.user.isPlatformAdmin) return null;
  return auth.user;
}

export async function requirePlatformAdminApi() {
  const user = await getPlatformAdmin();
  if (!user) throw new ApiError(403, "Platform administrator access is required.", undefined, "FORBIDDEN");
  return user;
}

export async function getPlatformData() {
  const [orgs, plans, userCount, peopleCount, recordCount, audits, setting, sessionCount] = await Promise.all([
    prisma.organization.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        subscription: { include: { plan: true } },
        _count: { select: { people: true, memberships: true, attendanceRecords: true, groups: true } },
      },
      take: 300,
    }),
    prisma.plan.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.user.count(),
    prisma.person.count(),
    prisma.attendanceRecord.count(),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 15, include: { user: { select: { name: true, email: true } }, org: { select: { name: true } } } }),
    prisma.platformSetting.findUnique({ where: { key: "general" } }),
    prisma.attendanceSession.count(),
  ]);

  const activeOrgs = orgs.filter((o) => o.status === "ACTIVE").length;
  const suspended = orgs.filter((o) => o.status === "SUSPENDED").length;
  const byPlan = new Map<string, number>();
  for (const o of orgs) {
    const name = o.subscription?.plan.name ?? "No plan";
    byPlan.set(name, (byPlan.get(name) ?? 0) + 1);
  }

  const general = ((setting?.value ?? {}) as { allowSignups?: boolean; supportEmail?: string; maintenanceMessage?: string }) ?? {};

  return {
    totals: {
      orgs: orgs.length,
      activeOrgs,
      suspended,
      users: userCount,
      people: peopleCount,
      records: recordCount,
      sessions: sessionCount,
      byPlan: Array.from(byPlan.entries()).map(([name, count]) => ({ name, count })),
    },
    orgs: orgs.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      type: o.type,
      status: o.status,
      suspendedReason: o.suspendedReason,
      createdAt: o.createdAt.toISOString(),
      planId: o.subscription?.planId ?? null,
      planName: o.subscription?.plan.name ?? "No plan",
      subscriptionStatus: o.subscription?.status ?? null,
      people: o._count.people,
      members: o._count.memberships,
      groups: o._count.groups,
      records: o._count.attendanceRecords,
    })),
    plans: plans.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      description: p.description,
      priceMonthly: p.priceMonthly,
      priceYearly: p.priceYearly,
      currency: p.currency,
      limits: p.limits as Record<string, number>,
      features: Array.isArray(p.features) ? (p.features as string[]) : [],
      isActive: p.isActive,
      isPublic: p.isPublic,
      sortOrder: p.sortOrder,
    })),
    audits: audits.map((a) => ({
      id: a.id,
      action: a.action,
      actor: a.user?.name ?? a.actorEmail ?? "System",
      orgName: a.org?.name ?? "—",
      createdAt: a.createdAt.toISOString(),
    })),
    general: {
      allowSignups: general.allowSignups !== false,
      supportEmail: general.supportEmail ?? "jaorawalamuaddal7@gmail.com",
      maintenanceMessage: general.maintenanceMessage ?? "",
    },
  };
}

export type PlatformData = Awaited<ReturnType<typeof getPlatformData>>;
