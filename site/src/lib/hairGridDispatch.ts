import type { HairGridArchiveResult } from "./hairGridArchiveServer";
import { gridPrompt, layout, validLooks } from "./hairGrid";
import { gridGuide, validGridRaster } from "./hairGridRaster";
import { isHairGridSize } from "./hairGridSettings";
import { getHairGridSettingsForGeneration } from "./hairGridSettingsServer";
import { isHairImage } from "./hairGateway";
import { isPaidHairPhoto, viaOpenAi } from "./hairPaidProviders";
import { resolveHaircutColour } from "./tryon";

type Quota = { ok: boolean; left: number; reason?: string } | null;
type OpenAi = { provider: "openai"; key: string; retention: "standard"|"zdr"; policy: string };
type Ports = {
  reserveVisitor: () => Promise<Quota>;
  archive?: (validatedJpeg: string, policy: unknown) => Promise<HairGridArchiveResult>;
};
export function gridPolicy(retention: OpenAi["retention"]) { return `openai-${retention}-grid-v1`; }
export function gridStageAvailable() {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL) {
    return process.env.VERCEL_ENV === "production" && process.env.TRYON_HAIR_GRID_PUBLIC_ENABLED === "1";
  }
  return process.env.TRYON_HAIR_GRID_LOCAL_ENABLED === "1";
}
export async function gridDispatch(body: Record<string,unknown>, cfg: OpenAi, ports: Ports) {
  function reply(status: number, data: Record<string,unknown>) { return {status, data}; }
  if (!gridStageAvailable()) return reply(503,{error:"unavailable"});
  if (body.consent !== true || body.policy !== gridPolicy(cfg.retention)) return reply(400,{error:"consent_required"});
  const size=body.size;
  if (!isHairGridSize(size) || !validLooks(size,body.looks)) return reply(400,{error:"bad_grid"});
  const settings=await getHairGridSettingsForGeneration();
  if (!settings) return reply(503,{error:"unavailable"});
  if (!settings.sizes.includes(size)) return reply(409,{error:"grid_changed"});
  const image=body.image, shade=resolveHaircutColour(body.colour);
  if (body.colour !== undefined && !shade) return reply(400,{error:"bad_colour"});
  if (!isHairImage(image,1_000_000) || !isPaidHairPhoto(image)) return reply(400,{error:"bad_photo"});
  const guide=gridGuide(size);
  const a=await ports.reserveVisitor();
  if (!a || !a.ok) return reply(a ? 429 : 503,a ? {error:"quota",left:0} : {error:"unavailable"});
  const left=a.left;
  // A single provider, a single n=1 request, including the two input images.
  // Never retry on timeout, refusal, malformed output or an incorrectly arranged sheet.
  const result=await viaOpenAi(cfg.key,image,gridPrompt(size,body.looks,shade),fetch,{size:layout(size).providerSize,guide});
  if (!result.ok) return reply(result.kind==="refused" ? 422 : 502,{error:result.kind==="refused"?"try_another_photo":"unavailable",left});
  if (!validGridRaster(result.image,size,body.looks.length)) return reply(422,{error:"grid_mismatch",left});
  // Separate, explicit archive consent never makes generation depend on storage.
  const archive = body.archiveConsent === true
    ? await ports.archive?.(result.image, body.archivePolicy).catch(() => ({ saved: false })) ?? { saved: false }
    : undefined;
  return reply(200,{size,looks:body.looks, image:result.image, left, ...(archive ? { archive } : {})});
}
