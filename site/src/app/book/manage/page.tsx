import { Suspense } from "react";
import { ManageBooking } from "@/components/ManageBooking";
import { getLang } from "@/lib/lang";
import { visitorDict } from "@/lib/i18n";
import { getSettings } from "@/lib/data";
export async function generateMetadata() { const lang = getLang(); return { title: visitorDict(lang, (await getSettings()).greek_address).manage.title }; }
export default function Page() { return <Suspense><ManageBooking /></Suspense>; }
