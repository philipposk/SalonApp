import { NextResponse } from "next/server";
import { db, payReady, SERVER_SECRET, stripe, verifyStripeSignature, type Json } from "@/lib/pay-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || "";
const iso = (unix?: number | null) => (unix ? new Date(unix * 1000).toISOString() : null);
const apply = (kind: string, ref: string, member: string | null, plan: string | null, data: Json = {}) =>
  db().rpc("site_pay_apply", { p_secret: SERVER_SECRET, p_kind: kind, p_ref: ref, p_member: member, p_plan: plan, p_data: data });

// Stripe tells us here when money has actually arrived. Only then is credit added.
// Every line is keyed by the payment id, so a repeated notice changes nothing.
export async function POST(req: Request) {
  if (!payReady || !WEBHOOK_SECRET) return NextResponse.json({ error: "off" }, { status: 503 });
  const raw = await req.text();
  if (!verifyStripeSignature(raw, req.headers.get("stripe-signature"), WEBHOOK_SECRET)) return NextResponse.json({ error: "bad_signature" }, { status: 400 });
  const event = JSON.parse(raw) as { type: string; data: { object: Json } };
  const o = event.data.object;
  try {
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      const m = o.metadata ?? {};
      // Events from other products on the same Stripe account carry no plan and are ignored.
      if (!m.member_id || !m.plan_id) return NextResponse.json({ ok: true, skipped: true });
      if (o.customer) await apply("customer", String(o.customer), m.member_id, null);
      if (o.mode === "payment" && o.payment_status === "paid") {
        const { data, error } = await apply(m.kind === "gift" ? "gift" : "topup", `stripe:${o.payment_intent ?? o.id}`, m.member_id, m.plan_id, { recipient: m.recipient ?? "", style: m.style ?? "", message: m.message ?? "" });
        if (error || !data?.ok) throw new Error(error?.message ?? data?.reason ?? "apply failed");
      }
      // Subscriptions are credited from invoice.paid below (first month and every renewal).
    } else if (event.type === "invoice.paid") {
      const subId: string | undefined = o.subscription ?? o.parent?.subscription_details?.subscription;
      if (!subId) return NextResponse.json({ ok: true, skipped: true });
      const sub = await stripe("GET", `subscriptions/${subId}`);
      const m = sub.metadata ?? {};
      if (!m.member_id || !m.plan_id) return NextResponse.json({ ok: true, skipped: true });
      if (Number(o.amount_paid) <= 0) return NextResponse.json({ ok: true, skipped: true });
      const periodEnd = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
      const { data, error } = await apply("sub_paid", `stripe:${o.id}`, m.member_id, m.plan_id, { subscription: subId, period_end: iso(periodEnd) });
      if (error || !data?.ok) throw new Error(error?.message ?? data?.reason ?? "apply failed");
    } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      if (!o.metadata?.member_id) return NextResponse.json({ ok: true, skipped: true });
      const periodEnd = o.current_period_end ?? o.items?.data?.[0]?.current_period_end;
      await apply("sub_status", String(o.id), null, null, { status: event.type.endsWith("deleted") ? "canceled" : o.status, cancel: Boolean(o.cancel_at_period_end), period_end: iso(periodEnd) });
    }
  } catch (e) {
    console.error("stripe webhook", event.type, e);
    return NextResponse.json({ error: "failed" }, { status: 500 }); // Stripe retries
  }
  return NextResponse.json({ ok: true });
}
