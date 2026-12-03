import { getServices, getSettings, getStaff } from "@/lib/data";
import { Desk } from "@/components/Desk";
export const metadata = { title: "Today", robots: { index: false } };
// The front-desk tablet view. /desk is a shorter address for the same screen.
export default async function Page() {
  const [services, staff, settings] = await Promise.all([getServices(), getStaff(), getSettings()]);
  return <Desk services={services} staff={staff} settings={settings} />;
}
