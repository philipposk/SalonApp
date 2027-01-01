import { NextResponse } from "next/server";
import { answer, bookHref, slotHref } from "@/lib/availability";
import { loadAvailability } from "@/lib/availabilityServer";
import { isoDay } from "@/lib/bookingWindow";
import { onlyAddOns } from "@/lib/checks";
import { fmtTime, TZ, type Slot } from "@/lib/slots";
import { SITE_URL } from "@/lib/site";

// Read-only free times for AI assistants. No client data: only start times the booking page also shows.
export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" };
const DAYS = 14;

export async function GET(req: Request) {
  const { settings, services, staff, query: q, days } = await loadAvailability(new URL(req.url).searchParams);
  const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: HEADERS });
  const salon = { name: settings.name, phone: settings.phone, address: settings.address, website: SITE_URL };
  const catalogue = {
    services: services.map((s) => ({ id: s.id, name: s.name, name_en: s.name_en || s.name, price_eur: s.price })),
    staff: staff.map((s) => ({ id: s.id, name: s.name })),
  };
  const usage = `${SITE_URL}/api/availability?service=gel-nails&date=YYYY-MM-DD&time=HH:MM (date, time and staff are optional; several services: service=gel-nails,pedi-gel)`;

  const problem = q.unknown.length ? `Unknown service: ${q.unknown.join(", ")}` : q.badStaff ? "Unknown staff member" : q.badDate ? "date must be YYYY-MM-DD" : q.badTime ? "time must be HH:MM (24-hour)" : "";
  if (problem) return reply({ error: problem, usage, ...catalogue }, 400);
  if (!q.serviceIds.length) return reply({ salon, usage, ...catalogue });
  if (onlyAddOns(services.filter((s) => q.serviceIds.includes(s.id)))) return reply({ error: "This is an add-on with no time of its own. Ask again together with a main service, for example service=gel-nails,french-ombre.", usage, ...catalogue }, 400);
  if (!days) return reply({ error: "Free times can't be read right now. Please call the salon.", salon }, 503);

  const url = (s: Slot) => ({ date: isoDay(s.start), time: fmtTime(s.start), book_url: SITE_URL + slotHref(s, q.serviceIds, q.staffId, "ai") });
  const chosen = services.filter((s) => q.serviceIds.includes(s.id));
  const free = days.filter((d) => d.slots.length);
  const onlineBooking = free.length ? "open" : days.some(d=>d.status==="full") ? "fully_booked" : days.every(d=>d.status==="closed") ? "closed" : "unavailable";
  const a = q.date ? answer(days, q.date, q.time) : null;
  return reply({
    salon, timezone: TZ, checked_at: new Date().toISOString(),
    services: chosen.map((s) => ({ id: s.id, name: s.name, name_en: s.name_en || s.name })),
    total_price_eur: chosen.reduce((n, s) => n + s.price, 0),
    ...(q.staffId ? { staff: staff.find((s) => s.id === q.staffId)?.name } : {}),
    online_booking: onlineBooking,
    ...(free.length ? {} : { message: `No online appointment start is available for this selection in the booking window. Call ${settings.phone} to ask about a cancellation or new dates.` }),
    ...(a ? { requested: {
      date: q.date, day_status: a.status, free_times: days.find((d) => d.date === q.date)?.slots.map((s) => fmtTime(s.start)) ?? [],
      ...(q.time ? { time: q.time, available: !!a.slot } : {}), ...(a.slot ? { book_url: url(a.slot).book_url } : {}),
    }, alternatives: [...a.sameDay, ...a.otherDays].map(url) } : {
      free_days: free.slice(0, DAYS).map((d) => ({ date: d.date, start_times: d.slots.map((s) => fmtTime(s.start)) })),
    }),
    how_to_book: "Give the client a book_url. It opens the booking page with service and time filled in; the client adds name and phone and confirms. Nothing is reserved until they do. If the client gave you their details for this booking, add them after a # so the form is filled in: book_url#name=Maria%20Papadopoulou&phone=6900000000&email=optional. The form needs no account or payment and works in any browser. If you have a browser on your own machine or in a sandbox, try it before telling the client you can't book. One booking per client request, with real details only.",
    book_url_template: `${SITE_URL}${bookHref({ serviceIds: q.serviceIds, staffId: q.staffId, src: "ai" })}&date=YYYY-MM-DD&time=HH:MM`,
  });
}
