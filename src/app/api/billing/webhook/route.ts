import { prisma } from "@/lib/prisma";
import { apiRoute, ok, ApiError } from "@/lib/api";
import { verifyStripeSignature } from "@/lib/payments";
import { audit } from "@/lib/audit";

interface StripeEvent {
  id: string;
  type: string;
  data: {
    object: {
      id?: string;
      customer?: string;
      subscription?: string;
      status?: string;
      client_reference_id?: string;
      metadata?: Record<string, string> | null;
    };
  };
}

/** Stripe webhook. Enabled when STRIPE_WEBHOOK_SECRET and STRIPE_SECRET_KEY are set. */
export const POST = apiRoute(async (req) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !process.env.STRIPE_SECRET_KEY) throw new ApiError(400, "Billing webhook is not configured.");

  const payload = await req.text();
  const signature = req.headers.get("stripe-signature");
  if (!verifyStripeSignature(payload, signature, secret)) throw new ApiError(400, "Invalid webhook signature.");

  let event: StripeEvent;
  try {
    event = JSON.parse(payload) as StripeEvent;
  } catch {
    throw new ApiError(400, "Invalid JSON payload.");
  }

  const object = event.data.object;
  const orgId = object.metadata?.orgId ?? object.client_reference_id ?? null;
  const planId = object.metadata?.planId ?? null;
  const cycle = object.metadata?.cycle === "yearly" ? "yearly" : "monthly";

  if (event.type === "checkout.session.completed" && orgId && planId) {
    const plan = await prisma.plan.findUnique({ where: { id: planId } });
    if (plan) {
      const now = new Date();
      const periodEnd = new Date(now);
      if (cycle === "yearly") periodEnd.setFullYear(periodEnd.getFullYear() + 1);
      else periodEnd.setMonth(periodEnd.getMonth() + 1);
      await prisma.subscription.upsert({
        where: { orgId },
        create: {
          orgId,
          planId: plan.id,
          status: "ACTIVE",
          billingCycle: cycle,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          stripeCustomerId: object.customer ?? null,
          stripeSubscriptionId: object.subscription ?? null,
        },
        update: {
          planId: plan.id,
          status: "ACTIVE",
          billingCycle: cycle,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          stripeCustomerId: object.customer ?? null,
          stripeSubscriptionId: object.subscription ?? null,
          cancelAtPeriodEnd: false,
        },
      });
      await audit({ orgId, action: "billing.subscription_activated", entity: "Subscription", meta: { plan: plan.name, cycle, eventId: event.id } });
    }
  }

  if (event.type === "customer.subscription.deleted" && orgId) {
    await prisma.subscription.updateMany({ where: { orgId }, data: { status: "CANCELLED", cancelAtPeriodEnd: false } });
    await audit({ orgId, action: "billing.subscription_cancelled", entity: "Subscription", meta: { eventId: event.id } });
  }

  if (event.type === "customer.subscription.updated" && orgId) {
    const map: Record<string, "ACTIVE" | "PAST_DUE" | "CANCELLED" | "TRIALING"> = {
      active: "ACTIVE",
      trialing: "TRIALING",
      past_due: "PAST_DUE",
      canceled: "CANCELLED",
      unpaid: "PAST_DUE",
    };
    const status = object.status ? map[object.status] : undefined;
    if (status) await prisma.subscription.updateMany({ where: { orgId }, data: { status } });
  }

  return ok({ received: true });
});
