import { Suspense } from "react";
import { ManageBooking } from "@/components/ManageBooking";
import { getLang } from "@/lib/lang";
import { visitorDict } from "@/lib/i18n";
import { getSettings } from "@/lib/data";
export async function generateMetadata() { const lang = getLang(); return { title: visitorDict(lang, (await getSettings()).greek_address).manage.title, robots: { index: false, follow: false } }; }
export default async function Page() { const { phone,email,address,name } = await getSettings(); return <Suspense><ManageBooking {...{phone,email,address,name}} /></Suspense>; }
