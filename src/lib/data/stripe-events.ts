/**
 * Stripe's webhook events, each applied once. Stripe retries until it gets a 2xx and can send one
 * event twice, so the event id is written first and a repeat stops there. If applying it throws,
 * the id is removed again so Stripe's retry is not taken for a repeat.
 *
 * Events and where they go:
 *   checkout.session.*              a Pay page (./online-pay.ts) or an autopay setup page (./autopay.ts)
 *   setup_intent.succeeded/failed   a bank account for autopay finished verifying
 *   payment_intent.*                an autopay charge; payment intents from Pay pages are ignored
 */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { stripeEvents } from "@/db/schema";
import type { CheckoutSession, PaymentIntent, SetupIntent } from "@/lib/stripe";
import { applyIntent, applySetupIntent, applySetupSession } from "./autopay";
import { applyCheckout, type CheckoutSource } from "./online-pay";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CHECKOUT_EVENTS: readonly string[] = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
];
const SETUP_EVENTS: readonly string[] = ["setup_intent.succeeded", "setup_intent.setup_failed"];
const INTENT_EVENTS: readonly string[] = ["payment_intent.succeeded", "payment_intent.processing", "payment_intent.payment_failed", "payment_intent.canceled"];

/** Every event type the webhook endpoint in Stripe should send (docs/online-payments.md, docs/autopay.md). */
export const WEBHOOK_EVENTS = [...CHECKOUT_EVENTS, ...SETUP_EVENTS, ...INTENT_EVENTS];

type StripeEvent = { id?: string; type?: string; data?: { object?: unknown } };

function route(type: string, object: unknown): { paymentId: string; apply: () => Promise<string> } | null {
  const o = object as { id?: unknown; metadata?: Record<string, string> | null } | undefined;
  if (!o || typeof o.id !== "string") return null;
  if (CHECKOUT_EVENTS.includes(type)) {
    const s = o as CheckoutSession;
    if (s.mode === "setup") {
      if (type !== "checkout.session.completed" && type !== "checkout.session.expired") return null;
      return { paymentId: "", apply: () => applySetupSession(s, type) };
    }
    return { paymentId: s.metadata?.payment_id || s.client_reference_id || "", apply: () => applyCheckout(s, type as CheckoutSource) };
  }
  if (SETUP_EVENTS.includes(type)) return { paymentId: "", apply: () => applySetupIntent(o as SetupIntent) };
  if (INTENT_EVENTS.includes(type)) {
    const pi = o as PaymentIntent;
    if (pi.metadata?.autopay !== "1") return null;
    return { paymentId: pi.metadata?.payment_id ?? "", apply: () => applyIntent(pi, type) };
  }
  return null;
}

export async function handleStripeEvent(event: StripeEvent): Promise<string> {
  const type = String(event.type || "");
  const routed = route(type, event.data?.object);
  if (!routed || !event.id) return "ignored";

  const fresh = await db
    .insert(stripeEvents)
    .values({ id: String(event.id), type, paymentId: UUID_RE.test(routed.paymentId) ? routed.paymentId : null })
    .onConflictDoNothing()
    .returning({ id: stripeEvents.id });
  if (!fresh.length) return "duplicate";
  try {
    return await routed.apply();
  } catch (err) {
    await db.delete(stripeEvents).where(eq(stripeEvents.id, String(event.id)));
    throw err;
  }
}
