import { Suspense } from "react";
import { ManageBooking } from "@/components/ManageBooking";
import { getLang } from "@/lib/lang";
import { dicts } from "@/lib/i18n";
export function generateMetadata() { return { title: dicts[getLang()].manage.title }; }
export default function Page() { return <Suspense><ManageBooking /></Suspense>; }
