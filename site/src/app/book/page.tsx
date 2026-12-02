import { Suspense } from "react";
import { getServices, getSettings, getStaff } from "@/lib/data";
import { BookingFlow } from "@/components/BookingFlow";

import { getLang } from "@/lib/lang";
import { dicts } from "@/lib/i18n";

export function generateMetadata() { return { title: dicts[getLang()].nav.book }; }

export default async function BookPage() {
  const [settings, services, staff] = await Promise.all([getSettings(), getServices(), getStaff()]);
  return (
    <Suspense>
      <BookingFlow settings={settings} services={services} staff={staff} />
    </Suspense>
  );
}
