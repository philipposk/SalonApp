import { getDateStarts } from "./dateAvailability";
import { getServices, getSettings, getStaff } from "./data";
import { parseQuery, type AvailDay } from "./availability";
import { salonDays } from "./slots";
import { windowDays } from "./bookingWindow";

/** Reads the salon's live data once and works out the free days. `days` is null when it couldn't be read. */
export async function loadAvailability(q: URLSearchParams) {
  const [settings, services, staff] = await Promise.all([getSettings(), getServices(), getStaff()]);
  const query = parseQuery(q, services, staff);
  let days: AvailDay[] | null = null;
  if (query.serviceIds.length && !query.unknown.length && !query.badStaff && staff.length) {
    days=await getDateStarts({settings,services,staff,ids:query.serviceIds,artist:query.staffId,days:salonDays(windowDays(settings))}).catch(()=>null);
  }
  return { settings, services, staff, query, days };
}
