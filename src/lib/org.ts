import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { Membership, Organization, Plan, Role, Subscription, User } from "@prisma/client";
import { prisma } from "./prisma";
import { getAuth, setActiveOrg } from "./auth";
import { can as canDo, permissionsFor, type Permission } from "./rbac";
import { FEATURE_KEYS, type FeatureKey } from "./org-presets";
import { parseSettings, type OrgSettings } from "./org-settings";

export interface PlanLimits {
  maxPeople: number;
  maxGroups: number;
  maxMembers: number;
  maxAdmins: number;
  maxBranches: number;
}

export const UNLIMITED = -1;

export const FALLBACK_FREE_FEATURES: FeatureKey[] = ["manual_attendance", "notifications"];
export const FALLBACK_FREE_LIMITS: PlanLimits = {
  maxPeople: 25,
  maxGroups: 3,
  maxMembers: 3,
  maxAdmins: 1,
  maxBranches: 1,
};

export function parseLimits(raw: unknown): PlanLimits {
  const l = (raw && typeof raw === "object" ? raw : {}) as Partial<PlanLimits>;
  return {
    maxPeople: typeof l.maxPeople === "number" ? l.maxPeople : FALLBACK_FREE_LIMITS.maxPeople,
    maxGroups: typeof l.maxGroups === "number" ? l.maxGroups : FALLBACK_FREE_LIMITS.maxGroups,
    maxMembers: typeof l.maxMembers === "number" ? l.maxMembers : FALLBACK_FREE_LIMITS.maxMembers,
    maxAdmins: typeof l.maxAdmins === "number" ? l.maxAdmins : FALLBACK_FREE_LIMITS.maxAdmins,
    maxBranches: typeof l.maxBranches === "number" ? l.maxBranches : FALLBACK_FREE_LIMITS.maxBranches,
  };
}

export function parsePlanFeatures(raw: unknown): FeatureKey[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((f): f is FeatureKey => typeof f === "string" && (FEATURE_KEYS as readonly string[]).includes(f));
}

export interface OrgContext {
  user: User;
  membership: Membership;
  org: Organization;
  plan: Plan | null;
  subscription: Subscription | null;
  planName: string;
  settings: OrgSettings;
  permissions: Permission[];
  planFeatures: Set<FeatureKey>;
  limits: PlanLimits;
  /** Person linked to this membership (own profile, or child for parents). */
  personId: string | null;
  can: (permission: Permission) => boolean;
  /** True when the plan AND the organization settings allow this feature. */
  hasFeature: (feature: FeatureKey) => boolean;
  /** True when the plan includes this feature (ignores per-org toggle). */
  planAllows: (feature: FeatureKey) => boolean;
  count: {
    people: (extra?: { status?: "ACTIVE" | "INACTIVE" }) => Promise<number>;
    groups: () => Promise<number>;
    members: () => Promise<number>;
    admins: () => Promise<number>;
  };
}

type MembershipWithOrg = Membership & {
  org: Organization & { subscription: (Subscription & { plan: Plan }) | null };
};

function buildContext(user: User, membership: MembershipWithOrg): OrgContext {
  const org = membership.org;
  const subscription = org.subscription ?? null;
  const plan = subscription?.plan ?? null;
  const settings = parseSettings(org);
  const rolePermissions = (org.rolePermissions as Partial<Record<string, string[]>> | null) ?? null;
  const permissions = permissionsFor(membership.role as Role, membership.permissions ?? [], rolePermissions);
  const planFeatures = new Set<FeatureKey>(plan ? parsePlanFeatures(plan.features) : FALLBACK_FREE_FEATURES);
  const limits = plan ? parseLimits(plan.limits) : FALLBACK_FREE_LIMITS;
  const subscriptionActive = !subscription || ["ACTIVE", "TRIALING"].includes(subscription.status);

  const ctx: OrgContext = {
    user,
    membership,
    org,
    plan,
    subscription,
    planName: plan?.name ?? "Free",
    settings,
    permissions,
    planFeatures,
    limits,
    personId: membership.personId ?? null,
    can: (permission) => canDo(membership.role as Role, membership.permissions ?? [], rolePermissions, permission),
    planAllows: (feature) => subscriptionActive && planFeatures.has(feature),
    hasFeature: (feature) =>
      subscriptionActive && planFeatures.has(feature) && settings.features[feature] !== false,
    count: {
      people: (extra) => prisma.person.count({ where: { orgId: org.id, ...(extra?.status ? { status: extra.status } : {}) } }),
      groups: () => prisma.group.count({ where: { orgId: org.id } }),
      members: () => prisma.membership.count({ where: { orgId: org.id } }),
      admins: () =>
        prisma.membership.count({
          where: { orgId: org.id, role: { in: ["OWNER", "ADMIN"] }, status: "ACTIVE" },
        }),
    },
  };
  return ctx;
}

export async function getMembershipContext(userId: string, orgId: string): Promise<OrgContext | null> {
  const membership = await prisma.membership.findFirst({
    where: { userId, orgId, status: "ACTIVE", org: { status: "ACTIVE" } },
    include: { org: { include: { subscription: { include: { plan: true } } } } },
  });
  if (!membership) return null;
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return null;
  return buildContext(user, membership);
}

/** Context for the signed-in user's active organization. Null if none yet. */
export async function getOptionalOrgContext(): Promise<OrgContext | null> {
  const auth = await getAuth();
  if (!auth) return null;
  if (auth.activeOrgId) {
    const ctx = await getMembershipContext(auth.userId, auth.activeOrgId);
    if (ctx) return ctx;
  }
  const first = await prisma.membership.findFirst({
    where: { userId: auth.userId, status: "ACTIVE", org: { status: "ACTIVE" } },
    orderBy: { createdAt: "asc" },
    select: { orgId: true },
  });
  if (!first) return null;
  const ctx = await getMembershipContext(auth.userId, first.orgId);
  if (ctx) await setActiveOrg(first.orgId);
  return ctx;
}

/** Page helper: requires login and an active organization. */
export const requireOrg = cache(async (): Promise<OrgContext> => {
  const auth = await getAuth();
  if (!auth) redirect("/login");
  const ctx = await getOptionalOrgContext();
  if (!ctx) {
    if (auth.user.isPlatformAdmin) redirect("/platform");
    redirect("/onboarding");
  }
  return ctx;
});

/** List every organization the user belongs to (active status). */
export async function listUserOrgs(userId: string) {
  const memberships = await prisma.membership.findMany({
    where: { userId, status: "ACTIVE", org: { status: "ACTIVE" } },
    include: { org: { select: { id: true, name: true, type: true, logoUrl: true } } },
    orderBy: { createdAt: "asc" },
  });
  return memberships.map((m) => ({ ...m.org, role: m.role }));
}

export class LimitError extends Error {
  constructor(public limitKey: keyof PlanLimits, public limit: number, message: string) {
    super(message);
    this.name = "LimitError";
  }
}

/** Throw a LimitError when adding one more row would exceed the plan limit. */
export async function assertWithinLimit(
  ctx: OrgContext,
  key: "people" | "groups" | "members" | "admins",
  currentCount: number,
) {
  const map: Record<typeof key, keyof PlanLimits> = {
    people: "maxPeople",
    groups: "maxGroups",
    members: "maxMembers",
    admins: "maxAdmins",
  };
  const limitKey = map[key];
  const limit = ctx.limits[limitKey];
  if (limit === UNLIMITED) return;
  if (currentCount >= limit) {
    throw new LimitError(limitKey, limit, `Your ${ctx.planName} plan allows up to ${limit} ${key}. Upgrade to add more.`);
  }
}

export function limitText(limit: number): string {
  return limit === UNLIMITED ? "Unlimited" : String(limit);
}
