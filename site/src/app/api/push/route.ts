import { NextResponse } from "next/server";
import { waitUntil } from "@vercel/functions";
import * as webpush from "web-push";
import { sb } from "@/lib/supabase";
import { pushMessage, type PushEvent } from "@/lib/push/text";
import { SITE_URL } from "@/lib/site";

// Notifications on the admins' phones. GET: the public key a browser needs to sign up. POST: the database
// calls it when something is due. The POST carries nothing and needs no secret: what to send, and to whom,
// comes only from the database's own list, and each message is handed out once.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "fra1";
export const maxDuration = 60;

const SECRET = process.env.TRYON_SECRET || "";
type Key = { public: string; private: string };
let known: Key | null = null;

async function key(): Promise<Key | null> {
  const db = sb();
  if (known || !db || !SECRET) return known;
  let { data, error } = await db.rpc("site_push_key", { p_secret: SECRET });
  if (!error && !data) {
    const fresh = webpush.generateVAPIDKeys();
    ({ data, error } = await db.rpc("site_push_key", { p_secret: SECRET, p_public: fresh.publicKey, p_private: fresh.privateKey }));
  }
  if (error) console.error("[push] key", error.message);
  return (known = (data as Key | null) ?? null);
}

export async function GET() {
  const k = await key();
  return k ? NextResponse.json({ key: k.public }) : NextResponse.json({ error: "off" }, { status: 503 });
}

export async function POST() {
  if (!SECRET) return NextResponse.json({ error: "off" }, { status: 503 });
  waitUntil(send().catch((e) => console.error("[push]", e)));
  return NextResponse.json({ ok: true });
}

async function send() {
  const db = sb(), k = await key();
  if (!db || !k) return;
  const { data, error } = await db.rpc("site_push_claim", { p_secret: SECRET });
  if (error) { console.error("[push] claim", error.message); return; }
  const due = (data ?? []) as { id: string; endpoint: string; p256dh: string; auth: string; events: PushEvent[] }[];
  await Promise.all(due.map(async (d) => {
    let status = "sent";
    try {
      await webpush.sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, JSON.stringify(pushMessage(d.events)), {
        vapidDetails: { subject: SITE_URL, publicKey: k.public, privateKey: k.private }, TTL: 12 * 3600, urgency: "high", timeout: 10_000,
      });
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      status = code === 404 || code === 410 ? "gone" : !code || code === 429 || code >= 500 ? "retry" : "failed";
      console.error("[push] send", code ?? (e as Error).name); // never the address: it is a key to the phone
    }
    const { error: e } = await db.rpc("site_push_result", { p_secret: SECRET, p_device: d.id, p_events: d.events.map((x) => x.id), p_status: status });
    if (e) console.error("[push] result", e.message);
  }));
}
