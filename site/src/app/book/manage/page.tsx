import { PageSkeleton } from "@/components/Skeleton";
import { Suspense } from "react";
import { ManageBooking } from "@/components/ManageBooking";
import { getLang } from "@/lib/lang";
import { visitorDict } from "@/lib/i18n";
import { getSettings } from "@/lib/data";
import { waFindHref } from "@/lib/waLink";
export async function generateMetadata() { const lang = (await getLang()); return { title: visitorDict(lang, (await getSettings()).greek_address).manage.title, robots: { index: false, follow: false } }; }
export default async function Page() { const s = await getSettings(); const { phone,email,address,name } = s; return <Suspense fallback={<PageSkeleton shape="text" />}><ManageBooking {...{phone,email,address,name}} wa={waFindHref(s, (await getLang()))} sms={s.whatsapp?.bookings === true && s.whatsapp?.sms === true} /></Suspense>; }
