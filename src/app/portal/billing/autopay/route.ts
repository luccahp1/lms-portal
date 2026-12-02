import { requireClient } from "@/lib/auth/session";
import { autopayResponse } from "@/lib/pay";

// POST /portal/billing/autopay: turn autopay on (Stripe's page to save a card or bank account),
// change the saved one, or turn it off. src/lib/data/autopay.ts.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const viewer = await requireClient();
  return autopayResponse(viewer, await req.formData());
}

export function GET() {
  return new Response(null, { status: 303, headers: { location: "/portal/billing" } });
}
