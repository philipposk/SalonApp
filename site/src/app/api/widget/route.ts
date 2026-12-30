import { NextResponse } from "next/server";
import { sb } from "@/lib/supabase";
import { adminCards, type WidgetData } from "@/lib/widgets";

// What the admin widgets on a phone's home screen show. The phone sends the key it got when an admin
// connected it (Admin > Widgets); the database decides what that key may read.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "fra1";

const answer = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(req: Request) {
  const key = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get("authorization") ?? "")?.[1];
  // 401 makes the phone forget the key, so it is only for a key that is really not valid.
  if (!key) return answer({ error: "key" }, 401);
  const db = sb();
  if (!db) return answer({ error: "off" }, 503);
  const { data, error } = await db.rpc("site_widget_data", { p_key: key });
  if (error) { console.error("[widget]", error.message); return answer({ error: "unavailable" }, 503); }
  return data ? answer(adminCards(data as WidgetData)) : answer({ error: "key" }, 401);
}
