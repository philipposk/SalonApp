import { icsFor } from "@/lib/slots";

// Serves the booking as a calendar file. On iPhone and Mac Safari this opens
// the "Add to Calendar" sheet; other browsers download it and open Calendar/Outlook.
export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const start = new Date(q.get("start") ?? ""); const end = new Date(q.get("end") ?? "");
  if (isNaN(+start) || isNaN(+end) || end <= start) return new Response("Bad request", { status: 400 });
  const clip = (k: string) => (q.get(k) ?? "").slice(0, 300);
  const ics = icsFor({ uid:clip("uid"), title: clip("title"), start, end, location: clip("loc"), description: clip("desc") });
  return new Response(ics, {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="emily-nail-bar.ics"', "Cache-Control": "no-store" },
  });
}
