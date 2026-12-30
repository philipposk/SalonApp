import { getProducts, getSettings } from "@/lib/data";
import { BagView } from "@/components/BagView";

import { getLang } from "@/lib/lang";
import { dicts } from "@/lib/i18n";

export async function generateMetadata() { return { title: dicts[(await getLang())].shop.bag }; }

export default async function Bag() {
  const [products, settings] = await Promise.all([getProducts(), getSettings()]);
  return <BagView products={products} address={settings.address} phone={settings.phone} />;
}
