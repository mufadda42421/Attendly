import "server-only";
import crypto from "node:crypto";
import type { Plan } from "@prisma/client";
import { appUrl } from "./email";

/**
 * Stripe billing adapter. Billing stays disabled (and the UI says so) until
 * STRIPE_SECRET_KEY is configured. No fake payment simulation is used.
 */

export function isBillingConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

export interface CheckoutInput {
  orgId: string;
  orgName: string;
  plan: Plan;
  cycle: "monthly" | "yearly";
  customerEmail?: string | null;
  stripeCustomerId?: string | null;
}

export async function createCheckoutSession(input: CheckoutInput): Promise<{ url: string }> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Billing is not configured on this server.");
  const amount = input.cycle === "yearly" ? input.plan.priceYearly : input.plan.priceMonthly;
  if (amount <= 0) throw new Error("This plan is free and needs no checkout.");

  const params = new URLSearchParams();
  params.set("mode", "subscription");
  params.set("success_url", appUrl("/settings?tab=billing&checkout=success"));
  params.set("cancel_url", appUrl("/settings?tab=billing&checkout=cancelled"));
  params.set("client_reference_id", input.orgId);
  params.set("metadata[orgId]", input.orgId);
  params.set("metadata[planId]", input.plan.id);
  params.set("metadata[cycle]", input.cycle);
  params.set("line_items[0][quantity]", "1");
  params.set("line_items[0][price_data][currency]", input.plan.currency.toLowerCase());
  params.set("line_items[0][price_data][unit_amount]", String(amount));
  params.set("line_items[0][price_data][product_data][name]", `Attendly ${input.plan.name}`);
  params.set("line_items[0][price_data][product_data][description]", input.plan.description ?? `${input.plan.name} plan`);
  params.set("line_items[0][price_data][recurring][interval]", input.cycle === "yearly" ? "year" : "month");
  params.set("subscription_data[metadata][orgId]", input.orgId);
  params.set("subscription_data[metadata][planId]", input.plan.id);
  if (input.stripeCustomerId) params.set("customer", input.stripeCustomerId);
  else if (input.customerEmail) params.set("customer_email", input.customerEmail);

  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });
  const data = (await res.json()) as { url?: string; error?: { message?: string } };
  if (!res.ok || !data.url) throw new Error(data.error?.message ?? `Stripe error (${res.status})`);
  return { url: data.url };
}

/** Verify a Stripe webhook signature header (`t=...,v1=...`). */
export function verifyStripeSignature(payload: string, header: string | null, secret: string, toleranceSeconds = 300): boolean {
  if (!header) return false;
  const parts = header.split(",").reduce<Record<string, string[]>>((acc, part) => {
    const [k, v] = part.split("=");
    if (k && v) {
      acc[k] = acc[k] ?? [];
      acc[k].push(v);
    }
    return acc;
  }, {});
  const timestamp = parts.t?.[0];
  const signatures = parts.v1 ?? [];
  if (!timestamp || !signatures.length) return false;
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > toleranceSeconds) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex");
  return signatures.some((sig) => {
    try {
      return crypto.timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(expected, "hex"));
    } catch {
      return false;
    }
  });
}
