"use client";
import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useA } from "@/lib/i18n-admin";
import { head, why, WHY, type PushEvent } from "@/lib/push/text";
import { ThumbIcon } from "./Icons";

type Item = PushEvent & { phone?: string; sent?: boolean; useful?: boolean };
type Recent = { muted: string[]; items: Item[] };

// What needed a look lately on this device, each with "was it useful?". What the answers teach is
// worked out in the database (site_push_muted); anything it stopped sending is said here.
export function PushRecent({ endpoint }: { endpoint: string }) {
  const c = sb()!; const a = useA();
  const [data, setData] = useState<Recent | null>(null);
  const [all, setAll] = useState(false);
  const [err, setErr] = useState(false);
  const run = useCallback(async (fn: string, args: Record<string, unknown> = {}) => {
    const { data: d, error } = await c.rpc(fn, { p_endpoint: endpoint, ...args });
    setErr(Boolean(error)); if (d) setData(d as Recent);
  }, [c, endpoint]);
  useEffect(() => { void run("site_push_recent"); }, [run]);
  if (!data || (!data.items.length && !data.muted.length)) return null;

  const thumb = (e: Item, up: boolean) => (
    <button type="button" aria-label={up ? a("Useful") : a("Not useful")} aria-pressed={e.useful === up} onClick={() => run("site_push_vote", { p_event: e.id, p_useful: e.useful === up ? null : up })}
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border ${e.useful === up ? "border-accent bg-accent text-white" : "border-line"}`}><ThumbIcon size={20} down={!up} /></button>
  );
  return (
    <div className="grid gap-3 border-b border-line pb-4">
      <h3 className="font-medium">{a("Latest")}</h3>
      {data.items.slice(0, all ? undefined : 3).map((e) => (
        <div key={e.id} className="grid gap-2 rounded-xl border border-line px-4 py-3">
          <div><p className="break-words font-medium">{head(e)}</p>
            <p className="text-muted">{[why(e), [e.services, e.staff].filter(Boolean).join(", με "), !e.sent && a("Not sent")].filter(Boolean).join(" · ")}</p></div>
          <div className="flex items-center gap-2"><span className="mr-auto text-muted">{a("Was it useful?")}</span>
            {e.phone && /[1-9]/.test(e.phone) && <a href={`tel:${e.phone.replace(/[^+\d]/g, "")}`} className="btn-ghost min-h-11 !px-4">{a("Call")}</a>}
            {thumb(e, true)}{thumb(e, false)}</div>
        </div>
      ))}
      {!all && data.items.length > 3 && <button type="button" onClick={() => setAll(true)} className="btn-ghost w-fit">{a("Show more")}</button>}
      {data.muted.map((r) => (
        <div key={r} className="flex flex-wrap items-center justify-between gap-2"><p className="text-muted">{a("No longer sent on its own, because it was rarely useful: {0}", WHY[r] ?? r)}</p>
          <button type="button" onClick={() => run("site_push_unmute", { p_reason: r })} className="btn-ghost min-h-11">{a("Send again")}</button></div>
      ))}
      <p className="text-muted">{a("It learns from your answers. A free place, a booking about to start and a client who is waiting always come.")}</p>
      {err && <p role="alert" className="text-accent">{a("Couldn't save. Please try again.")}</p>}
    </div>
  );
}
