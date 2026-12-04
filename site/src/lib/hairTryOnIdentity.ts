// Server-only helpers for haircut/recolour quotas. Never log the input request,
// bearer token, browser token or user record. Only opaque HMAC buckets go to SQL.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const HAIR_BROWSER_COOKIE = "__Host-emily-hair-browser";
export const HAIR_BROWSER_COOKIE_MAX_AGE = 90 * 24 * 60 * 60;

type IdentityRequest = {
  headers: Pick<Headers, "get">;
  cookies: { get(name: string): { value: string } | undefined };
};
type VerifiedUser = {
  email?: string;
  email_confirmed_at?: string;
  is_anonymous?: boolean;
};
type UserResult = {
  data: { user: VerifiedUser | null };
  error: { status?: number } | null;
};
type IdentityOptions = {
  /** A random, private server secret of at least 32 bytes. Keep it stable. */
  secret: string;
  /** Supply a server-side Supabase auth.getUser(jwt), not client session claims. */
  getUser?: (jwt: string) => Promise<UserResult>;
  now?: () => number;
};

type BrowserCookie = {
  name: typeof HAIR_BROWSER_COOKIE;
  value: string;
  options: { httpOnly: true; secure: true; path: "/"; sameSite: "lax"; maxAge: number };
};
type BrowserIdentity = {
  ok: true;
  browserBucket: string;
  hadValidCookie: boolean;
  cookie?: BrowserCookie;
};
type VerifiedIdentity = (BrowserIdentity & { tier: "anonymous"; verifiedBucket?: never })
  | (BrowserIdentity & { tier: "verified"; verifiedBucket: string });

export type HairTryOnIdentity = VerifiedIdentity
  | { ok: false; reason: "invalid_authorization" | "email_unverified" | "identity_unavailable" };

const COOKIE_FORMAT = /^(v1\.[A-Za-z0-9_-]{43}\.\d{1,12})\.([A-Za-z0-9_-]{43})$/;
const BEARER = /^Bearer[ \t]+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i;
const MAX_AUTH_LENGTH = 16_384;
const VERIFY_TIMEOUT_MS = 3_000;

function hmac(secret: string, purpose: "cookie" | "browser" | "verified", value: string) {
  return createHmac("sha256", secret).update(`emily/hair-try-on/${purpose}/v1\0`).update(value);
}

function decodeCookie(raw: string | undefined, secret: string, now: number): string | null {
  if (!raw || raw.length > 110) return null;
  const match = COOKIE_FORMAT.exec(raw);
  if (!match) return null;
  const [, payload, signature] = match;
  const [, id, expires] = payload.split(".");
  if (Number(expires) <= now) return null;
  const expected = hmac(secret, "cookie", payload).digest("base64url");
  // Format check above makes both inputs exactly 43 ASCII bytes.
  return timingSafeEqual(Buffer.from(signature, "ascii"), Buffer.from(expected, "ascii")) ? id : null;
}

function browserIdentity(raw: string | undefined, secret: string, now: number): BrowserIdentity {
  const validId = decodeCookie(raw, secret, now);
  const id = validId ?? randomBytes(32).toString("base64url");
  const browserBucket = hmac(secret, "browser", id).digest("hex");
  if (validId) return { ok: true, browserBucket, hadValidCookie: true };
  const payload = `v1.${id}.${now + HAIR_BROWSER_COOKIE_MAX_AGE}`;
  return {
    ok: true,
    browserBucket,
    hadValidCookie: false,
    cookie: {
      name: HAIR_BROWSER_COOKIE,
      value: `${payload}.${hmac(secret, "cookie", payload).digest("base64url")}`,
      options: { httpOnly: true, secure: true, path: "/", sameSite: "lax", maxAge: HAIR_BROWSER_COOKIE_MAX_AGE },
    },
  };
}

function badAuthorization(status: number | undefined) {
  return status === 400 || status === 401 || status === 403 || status === 422;
}

async function verifiedUser(getUser: NonNullable<IdentityOptions["getUser"]>, jwt: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("User verification timed out")), VERIFY_TIMEOUT_MS);
    });
    const result = await Promise.race([getUser(jwt), timeout]);
    if (result.error) {
      return { user: null, reason: badAuthorization(result.error.status) ? "invalid_authorization" : "identity_unavailable" } as const;
    }
    return result.data.user
      ? { user: result.data.user } as const
      : { user: null, reason: "invalid_authorization" } as const;
  } catch {
    return { user: null, reason: "identity_unavailable" } as const;
  } finally { if (timer !== undefined) clearTimeout(timer); }
}

/**
 * A missing/tampered browser cookie gets a new identity, but callers must not
 * spend any quota until hadValidCookie is true on a subsequent request. A
 * supplied invalid bearer never silently gets an anonymous allowance.
 */
export async function resolveHairTryOnIdentity(req: IdentityRequest, options: IdentityOptions): Promise<HairTryOnIdentity> {
  const { secret, getUser } = options;
  const now = Math.floor((options.now?.() ?? Date.now()) / 1000);
  if (Buffer.byteLength(secret, "utf8") < 32 || !Number.isSafeInteger(now) || now < 0) {
    return { ok: false, reason: "identity_unavailable" };
  }

  const auth = req.headers.get("authorization");
  let verifiedBucket: string | undefined;
  if (auth !== null) {
    const bearer = auth.length <= MAX_AUTH_LENGTH ? BEARER.exec(auth) : null;
    if (!bearer) return { ok: false, reason: "invalid_authorization" };
    if (!getUser) return { ok: false, reason: "identity_unavailable" };
    const result = await verifiedUser(getUser, bearer[1]);
    if (!result.user) return { ok: false, reason: result.reason };
    const email = result.user.email?.trim().normalize("NFC").toLowerCase();
    const confirmedAt = Date.parse(result.user.email_confirmed_at ?? "");
    if (result.user.is_anonymous || !email || email.length > 320 || !/^[^@\s]+@[^@\s]+$/u.test(email) || !Number.isFinite(confirmedAt)) {
      return { ok: false, reason: "email_unverified" };
    }
    verifiedBucket = hmac(secret, "verified", email).digest("hex");
  }

  const browser = browserIdentity(req.cookies.get(HAIR_BROWSER_COOKIE)?.value, secret, now);
  return verifiedBucket
    ? { ...browser, tier: "verified", verifiedBucket }
    : { ...browser, tier: "anonymous" };
}
