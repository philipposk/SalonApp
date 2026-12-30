import Anthropic from "@anthropic-ai/sdk";
import { report, whyOf } from "@/lib/services";

// The one place where both WhatsApp assistants call the model. Claude directly first; if that call fails
// for any reason (key, credit, limits, outage, timeout), the same request goes to the same Claude model
// through OpenRouter. Only the model call is repeated: lookups already made are in the messages, and
// questions, bookings and replies happen in the caller, once, after an answer came back.
//
// ANTHROPIC_API_KEY   the normal way
// OPENROUTER_API_KEY  the backup; without it a failed call is just retried once, as before
// WA_BACKUP_MODEL     OpenRouter's name for the model (default: the same model)

type Params = Omit<Anthropic.Beta.MessageCreateParamsNonStreaming, "betas" | "fallbacks">;
type Res = Anthropic.Beta.BetaMessage;
type Via = "claude" | "openrouter";

const SKIP_MS = 120_000; // after a failure, go straight to the backup this long instead of waiting for the same failure
const RESERVE_MS = 15_000; // time kept for the backup when Claude hangs
let claudeDownUntil = 0;

const backupKey = () => process.env.OPENROUTER_API_KEY || "";
export const modelReady = () => Boolean(process.env.ANTHROPIC_API_KEY || backupKey());

// claude-sonnet-5-5 → anthropic/claude-sonnet-5.5
export const backupModel = (model: string) => process.env.WA_BACKUP_MODEL || `anthropic/${model.replace(/-(\d+)-(\d+)$/, "-$1.$2")}`;

// Thinking belongs to the account and provider that wrote it, so the other one gets that turn without it, on every call.
function withoutThinking(messages: Params["messages"], keep: (content: object) => boolean): Params["messages"] {
  return messages.flatMap((m) => {
    if (m.role !== "assistant" || typeof m.content === "string" || keep(m.content)) return [m];
    const content = m.content.filter((b) => !["thinking", "redacted_thinking", "fallback"].includes(b.type));
    return content.length ? [{ ...m, content }] : [];
  });
}

function viaClaude(p: Params, timeout: number, maxRetries: number): Promise<Res> {
  return new Anthropic().beta.messages.create({ ...p, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }, { timeout, maxRetries });
}

function viaOpenRouter(p: Params, timeout: number): Promise<Res> {
  const client = new Anthropic({ baseURL: process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api", authToken: backupKey(), apiKey: null });
  // provider is OpenRouter's own field: only hosts that don't keep or train on what is sent
  const body = { ...p, model: backupModel(p.model), provider: { data_collection: "deny" } };
  return client.beta.messages.create(body as Anthropic.Beta.MessageCreateParamsNonStreaming, { timeout, maxRetries: 0 });
}

const why = (e: unknown) => (e instanceof Anthropic.APIError ? `${e.status ?? "no answer"} ${e.message}` : String((e as Error)?.message ?? e)).slice(0, 200);

/** Calls for one answer. Once an answer has moved to the backup it stays there. Callers put `res.content` itself,
 *  not a copy, into the messages: that is how it is known who wrote which turn. */
export function modelFor(tag: string, capMs: number) {
  let via: Via | null = null;
  const wroteBy = new WeakMap<object, Via>();
  return async (p: Params, left: number): Promise<{ res: Res; via: Via }> => {
    const started = Date.now(), remaining = () => left - (Date.now() - started);
    const backup = Boolean(backupKey()), direct = Boolean(process.env.ANTHROPIC_API_KEY);
    const run = async (to: Via): Promise<{ res: Res; via: Via }> => {
      const messages = withoutThinking(p.messages, (content) => wroteBy.get(content) === to);
      const res = to === "claude"
        ? await viaClaude({ ...p, messages }, Math.max(4_000, Math.min(capMs, backup ? remaining() - RESERVE_MS : remaining())), !backup && left > capMs + 10_000 ? 1 : 0)
        : await viaOpenRouter({ ...p, messages }, Math.max(4_000, Math.min(capMs * 2, remaining())));
      // a 200 with no message in it is a failure too
      if (!Array.isArray(res?.content) || !res.stop_reason) throw new Error("empty answer");
      via = to;
      wroteBy.set(res.content, to);
      report(to, true);
      return { res, via: to };
    };
    const failed = (to: Via, e: unknown) => report(to, false, whyOf(e instanceof Anthropic.APIError ? e.status : undefined, why(e)));
    if (!backup) try { return await run("claude"); } catch (e) { failed("claude", e); throw e; }
    const order: Via[] = !direct ? ["openrouter"] : via === "openrouter" || Date.now() < claudeDownUntil ? ["openrouter", "claude"] : ["claude", "openrouter"];
    for (const [i, to] of order.entries()) {
      try { return await run(to); } catch (e) {
        failed(to, e);
        if (to === "claude") claudeDownUntil = Date.now() + SKIP_MS;
        console.error(`[${tag}] ${to} failed:`, why(e));
        if (i === order.length - 1 || remaining() < 4_000) throw e;
      }
    }
    throw new Error("no model available");
  };
}
