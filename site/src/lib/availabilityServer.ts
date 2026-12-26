import { getBusy, getServices, getSettings, getStaff } from "./data";
import { freeDays, parseQuery, type AvailDay } from "./availability";
import { salonDays } from "./slots";
import { windowDays } from "./bookingWindow";

/** Reads the salon's live data once and works out the free days. `days` is null when it couldn't be read. */
export async function loadAvailability(q: URLSearchParams) {
  const [settings, services, staff] = await Promise.all([getSettings(), getServices(), getStaff()]);
  const query = parseQuery(q, services, staff);
  let days: AvailDay[] | null = null;
  if (query.serviceIds.length && !query.unknown.length && !query.badStaff && staff.length) {
    const all = salonDays(windowDays(settings)), day = 86400000;
    const busy = await getBusy(new Date(+all[0] - day).toISOString(), new Date(+all[all.length - 1] + day).toISOString());
    if (busy) days = freeDays({ settings, services, staff, busy, serviceIds: query.serviceIds, staffId: query.staffId });
  }
  return { settings, services, staff, query, days };
}
