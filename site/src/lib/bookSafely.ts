import { createBooking } from "./data";
import type { BookingRequest, BookingResult } from "./types";

/**
 * "unsure" means the request was lost on the way, so the booking may or may not exist. Sending the very
 * same request again is safe: for ten minutes the database answers with the booking it already made (site_book).
 */
export async function bookSafely(req: BookingRequest, wait = 1500, send = createBooking): Promise<BookingResult> {
  const first = await send(req);
  if (first.ok || first.error !== "unsure") return first;
  await new Promise((r) => setTimeout(r, wait));
  return send(req);
}
