import { cookies } from "next/headers";
import { visitorDict, isLang, LANG_COOKIE, type GreekAddress, type Lang } from "./i18n";

// Server side: the visitor's language from the cookie, Greek by default.
export function getLang(): Lang {
  const v = cookies().get(LANG_COOKIE)?.value;
  return isLang(v) ? v : "el";
}
export const getT = (address?: GreekAddress) => visitorDict(getLang(), address);
