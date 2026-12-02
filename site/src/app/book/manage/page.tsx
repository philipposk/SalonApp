import { Suspense } from "react";
import { ManageBooking } from "@/components/ManageBooking";
export const metadata = { title: "Manage booking" };
export default function Page() { return <Suspense><ManageBooking /></Suspense>; }
