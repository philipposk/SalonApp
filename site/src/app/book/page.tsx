import { Suspense } from "react";
import { getServices, getSettings, getStaff } from "@/lib/data";
import { BookingFlow } from "@/components/BookingFlow";
import { salonInspirationByStaff } from "@/lib/photos";

import { getLang } from "@/lib/lang";
import { visitorDict } from "@/lib/i18n";

export async function generateMetadata() { const lang = (await getLang()); return { title: visitorDict(lang, (await getSettings()).greek_address).nav.book }; }

export default async function BookPage() {
  const [settings, services, staff] = await Promise.all([getSettings(), getServices(), getStaff()]);
  return (
    <Suspense>
      <BookingFlow settings={settings} services={services} staff={staff} inspiration={salonInspirationByStaff(staff)} />
    </Suspense>
  );
}
