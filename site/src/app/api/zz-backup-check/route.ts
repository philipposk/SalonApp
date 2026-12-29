// TEMPORARY, preview only: checks the OpenRouter backup with made-up questions. Removed before merging.
import { NextResponse } from "next/server";
import { modelFor } from "@/lib/wa/model";
import type Anthropic from "@anthropic-ai/sdk";
export const dynamic = "force-dynamic";
export const maxDuration = 120;
export async function GET() {
  if (process.env.VERCEL_ENV !== "preview") return NextResponse.json({}, { status: 404 });
  const out: unknown[] = [{ claudeKey: !!process.env.ANTHROPIC_API_KEY, backupKey: !!process.env.OPENROUTER_API_KEY }];
  const real = process.env.ANTHROPIC_API_KEY;
  try {
    const ask = modelFor("check", 25_000);
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: "Is Monday free at 11:00, and Tuesday at 12:00? Look up Monday first, then Tuesday in a separate step, then answer in one line." }];
    for (let i = 0; i < 4; i++) {
      if (i === 1 || !real) process.env.ANTHROPIC_API_KEY = "sk-ant-wrong"; // Claude fails from the second step on
      const t = Date.now();
      const { res, via } = await ask({ model: "claude-sonnet-5-5", max_tokens: 2000, messages, output_config: { effort: "low" }, cache_control: { type: "ephemeral" }, tool_choice: { type: i === 3 ? "none" : "auto" },
        system: [{ type: "text", text: "You are a made-up salon's test assistant. Always use the tool before answering. " + "This line only makes the text long enough to be cached. ".repeat(150), cache_control: { type: "ephemeral" } }],
        tools: [{ name: "free_times", description: "Free times on one day", input_schema: { type: "object", properties: { day: { type: "string" } }, required: ["day"] } }] }, 60_000);
      out.push({ i, via, ms: Date.now() - t, model: res.model, stop: res.stop_reason, usage: res.usage, blocks: res.content.map((b) => (b.type === "text" ? b.text : b.type === "tool_use" ? JSON.stringify(b.input) : b.type)) });
      messages.push({ role: "assistant", content: res.content });
      const uses = res.content.filter((b) => b.type === "tool_use");
      if (!uses.length) break;
      messages.push({ role: "user", content: uses.map((u) => ({ type: "tool_result" as const, tool_use_id: (u as { id: string }).id, content: '{"free":["11:00","12:00"]}' })) });
    }
  } catch (e) { out.push({ error: String((e as Error).message).slice(0, 400) }); } finally { process.env.ANTHROPIC_API_KEY = real; }
  return NextResponse.json(out);
}
