import { NextResponse } from "next/server";
import { db, payReady, SERVER_SECRET, stripe, userFromRequest } from "@/lib/pay-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Starts a Stripe checkout for a prepaid card, a gift card or the monthly plan.
// The price always comes from the database (site_plans), never from the browser.
export async function POST(req: Request) {
  if (!payReady) return NextResponse.json({ error: "off" }, { status: 503 });
  const uid = await userFromRequest(req);
  if (!uid) return NextResponse.json({ error: "not_member" }, { status: 401 });
  let body: { plan?: string; recipient?: string; style?: string; message?: string } = {};
  try { body = await req.json(); } catch {}
  if (!body.plan) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const { data: ctx } = await db().rpc("site_pay_context", { p_secret: SERVER_SECRET, p_member: uid, p_plan: body.plan });
  if (!ctx?.ok) return NextResponse.json({ error: ctx?.reason ?? "generic" }, { status: ctx?.reason === "off" ? 503 : 400 });
  const plan = ctx.plan as { id: string; kind: "topup" | "gift" | "subscription"; name: string; price: number };
  if (plan.kind === "subscription" && ctx.subscription) return NextResponse.json({ error: "already" }, { status: 409 });

  const origin = new URL(req.url).origin;
  const meta = { member_id: uid, plan_id: plan.id, kind: plan.kind, recipient: String(body.recipient ?? "").slice(0, 80),
    ...(plan.kind === "gift" ? { style: String(body.style ?? "").slice(0, 20), message: String(body.message ?? "").slice(0, 200) } : {}) };
  const back = plan.kind === "gift" ? "/gift" : "/account";
  try {
    const session = await stripe("POST", "checkout/sessions", {
      mode: plan.kind === "subscription" ? "subscription" : "payment",
      success_url: `${origin}${back}?paid=1`,
      cancel_url: `${origin}${plan.kind === "gift" ? "/gift" : "/club"}`,
      client_reference_id: uid,
      ...(ctx.customer ? { customer: ctx.customer } : { customer_email: ctx.email, ...(plan.kind === "subscription" ? {} : { customer_creation: "always" }) }),
      line_items: { 0: { quantity: 1, price_data: {
        currency: "eur", unit_amount: Math.round(Number(plan.price) * 100),
        product_data: { name: `Emily Nail Bar: ${plan.name}` },
        ...(plan.kind === "subscription" ? { recurring: { interval: "month" } } : {}),
      } } },
      metadata: meta,
      ...(plan.kind === "subscription" ? { subscription_data: { metadata: meta } } : { payment_intent_data: { metadata: meta } }),
    });
    return NextResponse.json({ url: session.url });
  } catch (e) {
    console.error("checkout", e);
    return NextResponse.json({ error: "generic" }, { status: 502 });
  }
}

// Stops the monthly plan at the end of the paid month.
export async function DELETE(req: Request) {
  if (!payReady) return NextResponse.json({ error: "off" }, { status: 503 });
  const uid = await userFromRequest(req);
  if (!uid) return NextResponse.json({ error: "not_member" }, { status: 401 });
  const { data: ctx } = await db().rpc("site_pay_context", { p_secret: SERVER_SECRET, p_member: uid, p_plan: null });
  if (!ctx?.ok || !ctx.subscription) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    await stripe("POST", `subscriptions/${ctx.subscription}`, { cancel_at_period_end: true });
    await db().rpc("site_pay_apply", { p_secret: SERVER_SECRET, p_kind: "sub_status", p_ref: ctx.subscription, p_member: uid, p_plan: null, p_data: { cancel: true } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("cancel plan", e);
    return NextResponse.json({ error: "generic" }, { status: 502 });
  }
}
