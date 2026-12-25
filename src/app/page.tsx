import { prisma } from "@/lib/prisma";
import { LandingContent, type PublicPlan } from "@/components/landing/landing-content";
import { parsePlanFeatures } from "@/lib/org";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  let plans: PublicPlan[] = [];
  try {
    const rows = await prisma.plan.findMany({
      where: { isActive: true, isPublic: true },
      orderBy: { sortOrder: "asc" },
    });
    plans = rows.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      description: p.description,
      priceMonthly: p.priceMonthly,
      priceYearly: p.priceYearly,
      limits: (p.limits ?? null) as { maxPeople?: number } | null,
      features: parsePlanFeatures(p.features),
    }));
  } catch {
    // Database not reachable: the landing page still renders with fallback plans.
    plans = [];
  }
  return <LandingContent plans={plans} />;
}
