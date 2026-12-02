import { Suspense } from "react";
import { getServices, getSettings, getStaff } from "@/lib/data";
import { BookingFlow } from "@/components/BookingFlow";

export const revalidate = 60;
export const metadata = { title: "Book online" };

export default async function BookPage() {
  const [settings, services, staff] = await Promise.all([getSettings(), getServices(), getStaff()]);
  return (
    <Suspense>
      <BookingFlow settings={settings} services={services} staff={staff} />
    </Suspense>
  );
}
