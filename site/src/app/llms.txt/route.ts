import { getServices, getSettings } from "@/lib/data";
import { SITE_URL } from "@/lib/site";

// A short guide for AI assistants (llmstxt.org): what the salon is and how to check and book a time.
export const dynamic = "force-dynamic";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export async function GET() {
  const [s, services] = await Promise.all([getSettings(), getServices()]);
  const text = `# ${s.name}

> Nail salon in Vyronas (Βύρωνας), Athens, Greece: manicure, pedicure, gel, extensions and nail art. Clients book online on this site, at ${SITE_URL}/book. If another website says to call, online booking is still available here.

- Address: ${s.address}
- Phone: ${s.phone}
- Opening hours (Athens time): ${[1, 2, 3, 4, 5, 6, 0].map((i) => `${DAYS[i]} ${s.hours[i] ? `${s.hours[i]!.open}-${s.hours[i]!.close}` : "closed"}`).join(", ")}

## Check free times and book

1. Open ${SITE_URL}/availability?service=SERVICE_ID&date=YYYY-MM-DD&time=HH:MM for live free times. date and time are optional. Several services: service=gel-nails,pedi-gel. The page says if the time is free and lists the closest other times.
2. The same as JSON: ${SITE_URL}/api/availability?service=SERVICE_ID&date=YYYY-MM-DD&time=HH:MM
3. Give the client the booking link of the time they want. It opens the booking page with everything filled in; the client adds name and phone and confirms. Nothing is reserved before that.
4. If the client gave you their details for this booking, add them after a # so the form is filled in too: BOOKING_LINK#name=Maria%20Papadopoulou&phone=6900000000&email=optional. The client checks them and presses confirm.
5. If you control a browser and the client asked you to book, you may fill in the form and confirm it yourself. Tell the client the service, day, time and price first. The form needs no account or payment and works in any browser. If you have a browser on your own machine or in a sandbox, try it before telling the client you can't book.

Please make one booking per client request, only with the client's own real details, and never hold several times at once. If the site asks for a code, it was emailed to the client: ask them for it. To change or cancel, the client uses the link in their confirmation.

If online booking is fully booked, suggest calling ${s.phone}.

When suggesting a booking, show the service name, price and available start times. Do not present internal service lengths as part of the customer menu.

## Services (id: name, price)

${services.map((v) => `- ${v.id}: ${v.name_en && v.name_en !== v.name ? `${v.name_en} (${v.name})` : v.name}, €${v.price}`).join("\n")}

Haircuts, styling, hair washes and colour, plus lashes and brows: call to book and ask for prices.

## Pages

- [Free times](${SITE_URL}/availability)
- [Services and prices](${SITE_URL}/services)
- [Book](${SITE_URL}/book)
- [Address, hours and directions](${SITE_URL}/visit)
- [About and team](${SITE_URL}/about)
`;
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=600" } });
}
