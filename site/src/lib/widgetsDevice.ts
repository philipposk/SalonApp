// The app's own side of the home screen widgets (mobile/: SalonWidgets). Everything gives null outside the app
// and in app versions that have no widgets yet.
import { native } from "./app";
import { clientCard } from "./widgets";
import { sb } from "./supabase";
import type { DeviceVisit } from "./deviceBookings";
import type { Lang } from "./i18n";

/** `id`: the connected device in the database, empty when not connected. `canAdd`: the phone can place a widget from a button. `admin`: this build has the admin widgets. */
export type WidgetInfo = { id: string; canAdd: boolean; admin: boolean };
export const widgetInfo = () => native<WidgetInfo>("SalonWidgets", "info");
export const refreshWidgets = () => native("SalonWidgets", "refresh");
export const addWidget = (kind: string) => native("SalonWidgets", "add", { kind });
export const showVisits = (visits: DeviceVisit[] | null, lang: Lang) => native("SalonWidgets", "client", { card: visits ? JSON.stringify(clientCard(visits, lang)) : "" });

/** Gives this phone its own key to the numbers. */
export async function connectWidgets(lang: Lang): Promise<string> {
  const c = sb()!;
  const { data, error } = await c.rpc("site_widget_connect", { p_lang: lang });
  if (error) throw error;
  const { id, key } = data as { id: string; key: string };
  // The site's bot check knows the app by its browser name, so the widgets use the same one.
  const saved = await native("SalonWidgets", "connect", { id, key, url: `${location.origin}/api/widget`, agent: navigator.userAgent });
  if (!saved) { await c.rpc("site_widget_remove", { p_id: id }); throw new Error("phone"); }
  return id;
}

/** The phone forgets first, so nothing stays on the home screen even when there is no internet. */
export async function disconnectWidgets() {
  const info = await widgetInfo();
  if (!info?.id) return;
  await native("SalonWidgets", "disconnect");
  const { error } = await sb()!.rpc("site_widget_remove", { p_id: info.id });
  if (error) throw error;
}
