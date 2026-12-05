import { createHash, randomBytes, randomUUID } from "node:crypto";
import { sb } from "./supabase";

const JPEG_PREFIX = "data:image/jpeg;base64,";
const MAX_BASE64 = 4_000_000;
export const HAIR_GRID_ARCHIVE_POLICY = "salon-grid-archive-v1";

type Capability = { ref: string; deletionToken: string };
export type HairGridArchiveResult =
  | { saved: true; expiresAt: string } & Capability
  | { saved: false; ref?: string; deletionToken?: string };

function enabled(secret: string) {
  return process.env.TRYON_HAIR_ARCHIVE_ENABLED === "1" && Boolean(secret);
}

export async function readyArchivePolicy(secret: string): Promise<typeof HAIR_GRID_ARCHIVE_POLICY | undefined> {
  if (!enabled(secret)) return;
  try {
    const db = sb();
    if (!db) return;
    const { data, error } = await db.rpc("hair_grid_archive_ready", { p_secret: secret }).abortSignal(AbortSignal.timeout(2500));
    if (!error && data === true) return HAIR_GRID_ARCHIVE_POLICY;
  } catch { /* unavailable; never expose the optional checkbox */ }
}

// Only the result of a validated, newly generated grid reaches this function.
// The client input photo is not accepted as a parameter or persisted.
export async function saveHairGrid(image: string, policy: unknown, secret: string): Promise<HairGridArchiveResult> {
  if (!enabled(secret) || policy !== HAIR_GRID_ARCHIVE_POLICY || !image.startsWith(JPEG_PREFIX) || image.length > MAX_BASE64) {
    return { saved: false };
  }
  const cap = { ref: randomUUID(), deletionToken: randomBytes(32).toString("base64url") };
  try {
    const db = sb();
    if (!db) return { saved: false };
    const { data, error } = await db.rpc("hair_grid_archive_save", {
      p_secret: secret, p_ref: cap.ref,
      p_token_hash: createHash("sha256").update(cap.deletionToken).digest("hex"),
      p_policy: HAIR_GRID_ARCHIVE_POLICY, p_jpeg_b64: image.slice(JPEG_PREFIX.length),
    }).abortSignal(AbortSignal.timeout(4500));
    if (!error && typeof data === "string" && Number.isFinite(Date.parse(data))) {
      return { saved: true, ...cap, expiresAt: new Date(data).toISOString() };
    }
    if (!error && data === null) return { saved: false };
  } catch { /* A timeout may follow a DB commit. Still return the deletion capability. */ }
  return { saved: false, ...cap };
}
