import { cookies } from "next/headers";
import { dicts, isLang, LANG_COOKIE, type Lang } from "./i18n";

// Server side: the visitor's language from the cookie, Greek by default.
export function getLang(): Lang {
  const v = cookies().get(LANG_COOKIE)?.value;
  return isLang(v) ? v : "el";
}
export const getT = () => dicts[getLang()];
