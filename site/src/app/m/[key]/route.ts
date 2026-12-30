import { NextResponse } from "next/server";
import { sb } from "@/lib/supabase";
import { manageKey } from "@/lib/wa/bookingMessages";

// The "change or cancel" link in WhatsApp messages, or the short one in an SMS. A wrong or old link lands on the page that says so and helps find the booking.
export const dynamic = "force-dynamic";

export async function GET(req: Request, props: { params: Promise<{ key: string }> }) {
  const params = await props.params;
  let k = manageKey(params.key);
  if (!k && /^[a-z0-9]{10}$/.test(params.key)) k = ((await sb()?.rpc("site_short_link", { p_code: params.key }))?.data as typeof k) ?? null;
  const res = NextResponse.redirect(new URL(k ? `/book/manage?id=${k.id}&token=${k.token}` : "/book/manage?link=old", req.url), 307);
  res.headers.set("cache-control", "no-store");
  res.headers.set("x-robots-tag", "noindex");
  return res;
}
