"use client";

import { LoadingRows } from "./Skeleton";
import { useCallback, useEffect, useRef, useState } from "react";
import { sb } from "@/lib/supabase";
import { useA } from "@/lib/i18n-admin";
import { locale } from "@/lib/i18n";
import { fmtDate, fmtTime } from "@/lib/slots";
import { useLang } from "./Lang";

export type Desk = { testers: string[]; chats: { phone: string; name: string; last_at: string; needs_reply: boolean; reason: string | null; paused: boolean; last: string | null }[] };
type Chat = { phone: string; name: string; needs_reply: boolean; reason: string | null; paused: boolean; can_reply: boolean; messages: { id: number; role: "user" | "assistant" | "salon"; body: string; at: string }[] };

// The clients' WhatsApp chats. The ones the assistant passed on come first; a person can answer from here.
export function WhatsAppChats({ desk, reload }: { desk: Desk | null; reload: () => Promise<void> }) {
  const a = useA(); const loc = locale(useLang());
  const [open, setOpen] = useState<string | null>(null);
  if (!desk) return null;
  const why = (r: string | null) => r === "failed" ? a("The assistant couldn't answer") : r === "limit" ? a("Reached the daily limit") : r === "new_message" ? a("New message") : r ?? "";
  return (
    <section className="card grid gap-3 p-6">
      <h2 className="font-display text-xl">{a("Client chats")}</h2>
      {desk.chats.length === 0 ? <p className="text-muted">{a("No clients have written yet.")}</p> : (
        <ul className="grid gap-2">
          {desk.chats.map((c) => (
            <li key={c.phone} className={`rounded-xl border ${c.needs_reply ? "border-accent" : "border-line"}`}>
              <button type="button" aria-expanded={open === c.phone} onClick={() => setOpen(open === c.phone ? null : c.phone)} className="grid min-h-14 w-full gap-1 px-4 py-3 text-left">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="font-medium">{c.name || `+${c.phone}`}</span>
                  <span className="text-xs text-muted">{fmtDate(new Date(c.last_at), { day: "numeric", month: "short" }, loc)}, {fmtTime(new Date(c.last_at))}</span></span>
                {c.needs_reply ? <span className="text-accent">{a("Waiting for the salon")}{why(c.reason) ? `: ${why(c.reason)}` : ""}</span> : <span className="truncate text-muted">{c.last}</span>}
              </button>
              {open === c.phone && <Conversation phone={c.phone} onChange={reload} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Conversation({ phone, onChange }: { phone: string; onChange: () => Promise<void> }) {
  const a = useA(); const loc = locale(useLang()); const c = sb()!;
  const [chat, setChat] = useState<Chat | null>(null);
  const [text, setText] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const box = useRef<HTMLDivElement>(null); const last = useRef(0);
  const load = useCallback(async () => {
    const { data, error } = await c.rpc("site_wa_chat", { p_phone: phone });
    if (error || !data) { setErr(a("Couldn't load. Check the internet and try again.")); return; }
    setErr(""); setChat(data as Chat);
  }, [a, c, phone]);
  useEffect(() => { void load(); const id = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 10_000); return () => clearInterval(id); }, [load]);
  useEffect(() => { // to the newest message, but only when there is a new one
    const n = chat?.messages.at(-1)?.id ?? 0;
    if (n !== last.current && box.current) { last.current = n; box.current.scrollTop = box.current.scrollHeight; }
  }, [chat]);

  async function send(e: React.FormEvent) {
    e.preventDefault(); if (busy || !text.trim()) return;
    setBusy(true); setErr("");
    try {
      const { data } = await c.auth.getSession();
      const r = await fetch("/api/whatsapp/reply", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${data.session?.access_token ?? ""}` }, body: JSON.stringify({ phone, text }) });
      if (r.ok) { setText(""); await Promise.all([load(), onChange()]); }
      else setErr((await r.json().catch(() => ({}))).error === "too_late" ? a("WhatsApp only lets the salon write within 24 hours of the client's last message. Please call instead.") : a("The message wasn't sent. Please try again."));
    } catch { setErr(a("The message wasn't sent. Please try again.")); }
    setBusy(false);
  }
  async function set(what: "done" | "resume" | "pause") {
    setBusy(true);
    const { error } = await c.rpc("site_wa_chat_set", { p_phone: phone, p_what: what });
    if (error) setErr(a("Couldn't save. Please try again.")); else await Promise.all([load(), onChange()]);
    setBusy(false);
  }

  if (!chat) return err ? <p className="px-4 pb-4 text-muted">{err}</p> : <LoadingRows label={a("Loading…")} className="px-4 pb-4" />;
  return (
    <div className="grid gap-3 border-t border-line p-4">
      <div ref={box} className="grid max-h-[55vh] gap-2 overflow-y-auto" role="log">
        {chat.messages.map((m) => (
          <div key={m.id} className={`max-w-[85%] rounded-2xl px-3 py-2 ${m.role === "user" ? "justify-self-start bg-soft" : "justify-self-end border border-line"}`}>
            <span className="block text-xs text-muted">{m.role === "user" ? a("Client") : m.role === "salon" ? a("Salon") : a("Assistant")} · {fmtDate(new Date(m.at), { day: "numeric", month: "short" }, loc)}, {fmtTime(new Date(m.at))}</span>
            <span className="whitespace-pre-wrap break-words">{m.body}</span>
          </div>
        ))}
      </div>
      {chat.paused && <p className="text-muted">{a("You are answering this client. The assistant stays quiet for 12 hours after your last message.")}</p>}
      {chat.can_reply ? (
        <form onSubmit={send} className="grid gap-2">
          <textarea className="input" rows={2} aria-label={a("Your answer")} placeholder={a("Your answer")} value={text} onChange={(e) => setText(e.target.value)} />
          <button disabled={busy || !text.trim()} className="btn-primary min-h-11 disabled:opacity-50">{a("Send on WhatsApp")}</button>
        </form>
      ) : <p className="text-muted">{a("WhatsApp only lets the salon write within 24 hours of the client's last message. Please call instead.")}</p>}
      {err && <p role="alert" className="text-red-600">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <a href={`tel:+${phone}`} className="btn-ghost min-h-11">{a("Call {0}", `+${phone}`)}</a>
        {chat.needs_reply && !chat.paused && <button type="button" disabled={busy} onClick={() => set("done")} className="btn-ghost min-h-11">{a("Mark as answered")}</button>}
        {chat.paused ? <button type="button" disabled={busy} onClick={() => set("resume")} className="btn-ghost min-h-11">{a("Let the assistant answer again")}</button>
          : <button type="button" disabled={busy} onClick={() => set("pause")} className="btn-ghost min-h-11">{a("Keep the assistant out of this chat")}</button>}
      </div>
    </div>
  );
}

/** How many clients wait for a person. Checked once a minute while the page is in view. */
export function useWaWaiting(enabled: boolean, version?: unknown) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const c = sb(); if (!c || !enabled) return;
    const check = () => { if (document.visibilityState === "visible") c.rpc("site_wa_waiting").then(({ data, error }) => { if (!error) setN(Number(data) || 0); }); };
    check(); const id = setInterval(check, 60_000); document.addEventListener("visibilitychange", check);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", check); };
  }, [enabled, version]);
  return n;
}
