import type { SupabaseClient } from "@supabase/supabase-js";

/** What the team's screens read of a booking. The amounts come apart (withPrices): not everyone may see them. */
export const BOOKING_COLUMNS = "id,kind,staff_id,starts_at,ends_at,customer_name,customer_phone,notes,status,service_names,member_id,flags";
type Amounts = { id: string; price?: number | null; discount?: number | null };

/** Adds price and discount where the database lets this login see them. Without them the bookings still show. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function withPrices<T extends { id: string }>(c: SupabaseClient<any, "salon", any>, rows: T[]): Promise<(T & Amounts)[]> {
  if (!rows.length) return rows;
  const { data } = await c.rpc("site_booking_prices", { p_ids: rows.map((r) => r.id) });
  const by = new Map(((data as Amounts[] | null) ?? []).map((p) => [p.id, p]));
  return rows.map((r) => ({ ...r, ...by.get(r.id) }));
}
