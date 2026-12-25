import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError } from "@/lib/api";
import { createCheckoutSession, isBillingConfigured } from "@/lib/payments";
import { audit } from "@/lib/audit";

const schema = z.object({
  planId: z.string().min(1),
  cycle: z.enum(["monthly", "yearly"]).default("monthly"),
});

export const POST = apiRoute(async (req) => {
  const ctx = await requireOrgApi("org.billing");
  const data = await readJson(req, schema);
  const info = await clientInfo();

  if (!isBillingConfigured()) {
    throw new ApiError(
      400,
      "Billing is not configured on this server. Add STRIPE_SECRET_KEY to .env to enable online payments. Platform administrators can change plans manually in the meantime.",
      undefined,
      "BILLING_NOT_CONFIGURED",
    );
  }
  const plan = await prisma.plan.findUnique({ where: { id: data.planId } });
  if (!plan || !plan.isActive) throw new ApiError(404, "Plan not found.");
  if (plan.slug === "enterprise") throw new ApiError(422, "Enterprise plans are arranged with our sales team.");
  const cycle = data.cycle === "yearly" ? "yearly" : "monthly";
  const price = cycle === "yearly" ? plan.priceYearly : plan.priceMonthly;
  if (price <= 0) throw new ApiError(422, "This plan is free. No payment is needed.");

  try {
    const session = await createCheckoutSession({
      orgId: ctx.org.id,
      orgName: ctx.org.name,
      plan,
      cycle,
      customerEmail: ctx.user.email,
      stripeCustomerId: ctx.subscription?.stripeCustomerId ?? null,
    });
    await audit({
      orgId: ctx.org.id,
      userId: ctx.user.id,
      actorEmail: ctx.user.email,
      action: "billing.checkout_started",
      entity: "Plan",
      entityId: plan.id,
      meta: { plan: plan.name, cycle },
      ip: info.ip,
    });
    return ok({ ok: true, url: session.url });
  } catch (e) {
    throw new ApiError(502, e instanceof Error ? e.message : "Could not start checkout.");
  }
});
