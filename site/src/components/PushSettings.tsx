"use client";
import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useA } from "@/lib/i18n-admin";
import { updateSiteSettings } from "@/lib/updateSiteSettings";
import { currentPush, pushKeys, pushSupport, subscribePush, type PushSupport } from "@/lib/push/device";
import { PushRecent } from "./PushRecent";
import { BellIcon } from "./Icons";
import { Switch } from "./WhatsAppAdmin";

type Device = { id: string; name: string; login: string; this: boolean; every_new: boolean; every_move: boolean; every_cancel: boolean; quiet_from: string; quiet_to: string };
type State = { allowed: boolean; owner?: boolean; all?: boolean; devices?: Device[] };

// The bell on the admin page: notifications on this phone. The settings are the device's own, because the
// salon shares one login. Nothing shows for logins that may not use it yet (site_push_may in the database).
export function PushSettings({ onOpen }: { onOpen: (url: string) => void }) {
  const c = sb()!; const a = useA();
  const [state, setState] = useState<State | null>(null);
  const [sub, setSub] = useState<PushSubscription | null>(null);
  const [support, setSupport] = useState<PushSupport>("none");
  const [key, setKey] = useState("");
  // A tapped notification opens /admin?bell=1.
  const [open, setOpen] = useState(() => typeof location !== "undefined" && new URLSearchParams(location.search).has("bell"));
  const [fresh, setFresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [name, setName] = useState("");

  const load = useCallback(async () => {
    const s = await currentPush().catch(() => null);
    const { data } = await c.rpc("site_push_state", { p_endpoint: s?.endpoint ?? null });
    if (!data) return; // a bad connection, or the database part isn't there yet: no bell
    setSub(s); setSupport(pushSupport()); setState(data as State);
    setName((data as State).devices?.find((d) => d.this)?.name ?? "");
  }, [c]);
  useEffect(() => { void load(); }, [load]);
  // Fetched before the tap: an iPhone only asks for permission straight after one.
  useEffect(() => {
    if (open && !key) fetch("/api/push").then((r) => r.json()).then((r) => setKey(r.key ?? "")).catch(() => {});
  }, [open, key]);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const f = (e: MessageEvent) => { const url = e.data?.push; if (typeof url !== "string") return; if (url.includes("bell=")) { setOpen(true); setFresh((n) => n + 1); window.scrollTo({ top: 0 }); } else onOpen(url); };
    navigator.serviceWorker.addEventListener("message", f);
    return () => navigator.serviceWorker.removeEventListener("message", f);
  }, [onOpen]);

  if (!state?.allowed) return null;
  const mine = state.devices?.find((d) => d.this);
  const others = state.devices?.filter((d) => !d.this) ?? [];

  async function run(work: () => Promise<string | void>) {
    setBusy(true); setNote("");
    try { setNote((await work()) || ""); }
    catch (e) { setSupport(pushSupport()); setNote((e as Error).message === "denied" ? "" : a("Couldn't save. Please try again.")); }
    setBusy(false);
  }
  async function save(s: PushSubscription, set: Partial<Device>) {
    const { data, error } = await c.rpc("site_push_save", { ...pushKeys(s), p_set: set });
    if (error) throw error;
    setState(data as State);
  }
  const turnOn = () => run(async () => { const s = await subscribePush(key); await save(s, {}); setSub(s); });
  const change = (set: Partial<Device>) => run(async () => { if (sub) await save(sub, set); });
  const turnOff = (d: Device) => run(async () => {
    const { error } = await c.rpc("site_push_remove", { p_id: d.id });
    if (error) throw error;
    if (d.this) await sub?.unsubscribe().catch(() => {});
    await load();
  });
  const test = () => run(async () => {
    const { error } = await c.rpc("site_push_test", { p_endpoint: sub?.endpoint });
    if (error) throw error;
    return a("On its way. It shows in a few seconds.");
  });
  const openToAll = () => run(async () => {
    const all = !state.all;
    await updateSiteSettings(c, (d) => ({ ...d, push: { ...((d.push as object | undefined) ?? {}), all } }));
    setState({ ...state, all });
  });

  return (
    <>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="btn-ghost gap-2 !px-3.5 sm:!px-6"><BellIcon size={20} /><span className="sr-only sm:not-sr-only">{a("Notifications")}</span></button>
      {open && <section className="card grid w-full max-w-3xl gap-4 p-6" aria-busy={busy}>
        <h2 className="font-display text-xl">{a("Notifications on this device")}</h2>
        {!mine ? <>
          <p className="text-muted">{a("Only what needs a look: a place that opens up today or on the next working day, a booking that looks odd, or a client waiting on WhatsApp.")}</p>
          {support === "ok" && <button type="button" onClick={turnOn} disabled={busy || !key} className="btn-primary w-fit disabled:opacity-50">{a("Turn on")}</button>}
          {support === "install" && <ol className="grid list-decimal gap-1 pl-5">
            <li>{a("Tap Share, then “Add to Home Screen”.")}</li>
            <li>{a("Open Emily from the new icon and sign in here again.")}</li>
            <li>{a("Tap the bell and turn notifications on.")}</li>
          </ol>}
          {support === "blocked" && <p>{a("Notifications are blocked. Allow them for this site in the phone's settings, then open this page again.")}</p>}
          {support === "none" && <p>{a("This browser can't show notifications. Open the site in Chrome or Safari.")}</p>}
        </> : <>
          {sub && <PushRecent key={fresh} endpoint={sub.endpoint} />}
          <div><p className="font-medium">{a("Important")}</p><p className="mt-1 text-muted">{a("Always on: a place that opens up today or on the next working day, a booking that looks odd, or a client waiting on WhatsApp.")}</p></div>
          <Switch on={mine.every_new} disabled={busy} onClick={() => change({ every_new: !mine.every_new })} title={a("Every new online booking")} text={a("Many together come as one message.")} />
          <Switch on={mine.every_move} disabled={busy} onClick={() => change({ every_move: !mine.every_move })} title={a("Every change of time")} text={a("When a client moves their appointment.")} />
          <Switch on={mine.every_cancel} disabled={busy} onClick={() => change({ every_cancel: !mine.every_cancel })} title={a("Every cancellation")} text={a("When a client cancels.")} />
          <div className="grid gap-2">
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1.5 font-medium">{a("Quiet from")}
                <input type="time" className="input min-w-0 !px-3" key={mine.quiet_from} defaultValue={mine.quiet_from} onBlur={(e) => e.target.value && e.target.value !== mine.quiet_from && change({ quiet_from: e.target.value })} />
              </label>
              <label className="grid gap-1.5 font-medium">{a("Quiet to")}
                <input type="time" className="input min-w-0 !px-3" key={mine.quiet_to} defaultValue={mine.quiet_to} onBlur={(e) => e.target.value && e.target.value !== mine.quiet_to && change({ quiet_to: e.target.value })} />
              </label>
            </div>
            <p className="text-muted">{a("Also quiet on days the salon is closed. What comes in meanwhile arrives together the next working morning.")}</p>
          </div>
          <label className="grid gap-1.5 font-medium">{a("Whose device is this?")}
            <input className="input" maxLength={40} placeholder={a("For example: Emily's phone")} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() !== mine.name && change({ name })} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={test} disabled={busy} className="btn-primary disabled:opacity-50">{a("Send a test")}</button>
            <button type="button" onClick={() => turnOff(mine)} disabled={busy} className="btn-ghost disabled:opacity-50">{a("Turn off here")}</button>
          </div>
        </>}
        {note && <p role="status" className="text-accent">{note}</p>}
        {others.length > 0 && <div className="grid gap-2 border-t border-line pt-4">
          <h3 className="font-medium">{a("Other devices")}</h3>
          {others.map((d) => <div key={d.id} className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-2">
            <span className="min-w-0 break-words">{d.name || a("No name")} <span className="text-muted">· {d.login}</span></span>
            <button type="button" onClick={() => turnOff(d)} disabled={busy} className="btn-ghost min-h-11">{a("Remove")}</button>
          </div>)}
        </div>}
        {state.owner && <div className="border-t border-line pt-4">
          <Switch on={!!state.all} disabled={busy} onClick={openToAll} title={a("Let every admin turn them on")} text={a("Off: only your login sees the bell.")} />
        </div>}
      </section>}
    </>
  );
}
