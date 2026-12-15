import { and, desc, eq, inArray, isNull, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { clients, payments } from "@/db/schema";
import { formatMoney } from "@/lib/format";
import { notifyClient } from "./notifications";
import { markRecorded } from "./online-pay";
import { assertAdmin, resolveClientId, type Viewer } from "./viewer";

export type PaymentInput = { ref: string; amountCents: number; paidOn: string; note?: string };

/** Every payment the client has made, newest first. */
export async function listPayments(viewer: Viewer, clientId?: string) {
  const id = await resolveClientId(viewer, clientId);
  return db
    .select({ id: payments.id, ref: payments.ref, amountCents: payments.amountCents, paidOn: payments.paidOn, note: payments.note, seenAt: payments.seenAt })
    .from(payments)
    .where(eq(payments.clientId, id))
    .orderBy(desc(payments.paidOn), desc(payments.createdAt));
}

/**
 * Replace a client's payments with this set (how LMS Dash keeps the portal in step). Payments not
 * listed are removed, with their notice. A payment already here keeps its seenAt, so a client who
 * dismissed "Payment received" does not see it again after the next sync. Also stores the monthly
 * amount shown on their Billing page (null: no monthly services) and any credit (paid beyond what
 * is owed).
 */
export async function syncPayments(
  viewer: Viewer,
  clientId: string,
  account: { monthlyCents: number | null; creditCents: number; lateFees?: boolean },
  list: PaymentInput[],
) {
  assertAdmin(viewer);
  const id = await resolveClientId(viewer, clientId);
  const refs = list.map((p) => p.ref);
  const [[before], had] = await Promise.all([
    db.select({ monthlyCents: clients.monthlyCents }).from(clients).where(eq(clients.id, id)),
    db.select({ ref: payments.ref }).from(payments).where(eq(payments.clientId, id)),
  ]);
  await db.transaction(async (tx) => {
    await tx.update(clients).set(account).where(eq(clients.id, id));
    await tx
      .delete(payments)
      .where(and(eq(payments.clientId, id), refs.length ? notInArray(payments.ref, refs) : undefined));
    for (const p of list) {
      const values = { amountCents: p.amountCents, paidOn: p.paidOn, note: p.note ?? "" };
      await tx
        .insert(payments)
        .values({ agencyId: viewer.agencyId, clientId: id, ref: p.ref, ...values })
        .onConflictDoUpdate({ target: [payments.agencyId, payments.ref], set: { ...values, clientId: id } });
    }
  });
  // A Stripe payment Dash has recorded comes back with its payment intent as the ref: from now on
  // it is a real payment, and Billing stops showing it as "Received, processing".
  await markRecorded(id, refs);
  // The bell: each payment once (the key matches the one an online payment used when it was paid,
  // so a Stripe payment Dash sends back is not announced twice), and a change to the monthly price.
  const known = new Set(had.map((p) => p.ref));
  for (const p of list.filter((p) => !known.has(p.ref))) {
    await notifyClient(id, {
      kind: "payment",
      title: `Payment received: ${formatMoney(p.amountCents)}. Thank you!`,
      body: p.note ?? "",
      href: "/portal/billing#payments",
      key: `payment:${p.ref}`,
    });
  }
  if (before && before.monthlyCents !== account.monthlyCents) {
    await notifyClient(id, {
      kind: "pricing",
      title: account.monthlyCents ? `Your monthly price is now ${formatMoney(account.monthlyCents)}` : "Your monthly services have ended",
      body: before.monthlyCents && account.monthlyCents ? `It was ${formatMoney(before.monthlyCents)}. Your next invoice uses the new price.` : "",
      href: "/portal/billing",
    });
  }
  return listPayments(viewer, id);
}

/** The client dismissed the "Payment received" notice: mark these (or all unseen) as seen. */
export async function markPaymentsSeen(viewer: Viewer, ids?: string[]) {
  const id = await resolveClientId(viewer);
  if (viewer.previewBy) return; // an admin previewing never clears the client's notice
  await db
    .update(payments)
    .set({ seenAt: new Date() })
    .where(and(eq(payments.clientId, id), isNull(payments.seenAt), ids?.length ? inArray(payments.id, ids) : undefined));
}
