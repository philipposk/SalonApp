import { cookies } from "next/headers";
import { visitorDict, isLang, LANG_COOKIE, type GreekAddress, type Lang } from "./i18n";

// Server side: the visitor's language from the cookie, Greek by default.
export async function getLang(): Promise<Lang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(v) ? v : "el";
}
export const getT = async (address?: GreekAddress) => visitorDict(await getLang(), address);
