import { Suspense } from "react";
import { getServices, getSettings, getStaff } from "@/lib/data";
import { BookingFlow } from "@/components/BookingFlow";
import { salonInspirationByStaff } from "@/lib/photos";

import { getLang } from "@/lib/lang";
import { localText } from "@/lib/i18n-local";
import { SITE_URL } from "@/lib/site";

export async function generateMetadata() {
  const [lang, s] = await Promise.all([getLang(), getSettings()]); const l = localText[lang];
  // Booking links carry the service and time, so they all point search engines to one page.
  return { title: l.bookTitle, description: l.bookDesc(s.name), alternates: { canonical: `${SITE_URL}/book` } };
}

export default async function BookPage() {
  const [settings, services, staff] = await Promise.all([getSettings(), getServices(), getStaff()]);
  return (
    <Suspense>
      <BookingFlow settings={settings} services={services} staff={staff} inspiration={salonInspirationByStaff(staff)} />
    </Suspense>
  );
}
