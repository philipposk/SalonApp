import { NextResponse } from "next/server";
import { manageKey } from "@/lib/wa/bookingMessages";

// The "change or cancel" link in WhatsApp messages. A bad or cut-off link still lands on the help there.
export function GET(req: Request, { params }: { params: { key: string } }) {
  const k = manageKey(params.key);
  const res = NextResponse.redirect(new URL(k ? `/book/manage?id=${k.id}&token=${k.token}` : "/book/manage", req.url), 307);
  res.headers.set("cache-control", "no-store");
  res.headers.set("x-robots-tag", "noindex");
  return res;
}
