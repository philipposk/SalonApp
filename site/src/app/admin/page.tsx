import { getServices, getSettings, getStaff } from "@/lib/data";
import { StaffPortal } from "@/components/StaffPortal";
import { homeGalleryDefaults } from "@/lib/photos";
export const metadata = { title: "Team admin", robots: { index: false } };
export default async function Page() {
  const [services, staff, settings] = await Promise.all([getServices(), getStaff(), getSettings()]);
  return <StaffPortal services={services} demoStaff={staff} homeGalleries={homeGalleryDefaults(staff)} legacyNailLayout={settings.gallery_layouts?.home} />;
}
