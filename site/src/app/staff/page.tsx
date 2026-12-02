import { getServices, getStaff } from "@/lib/data";
import { StaffPortal } from "@/components/StaffPortal";
export const metadata = { title: "Staff", robots: { index: false } };
export default async function Page() {
  const [services, staff] = await Promise.all([getServices(), getStaff()]);
  return <StaffPortal services={services} demoStaff={staff} />;
}
