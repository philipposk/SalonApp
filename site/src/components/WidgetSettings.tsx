"use client";
import { useCallback, useEffect, useState } from "react";
import { appPlatform } from "@/lib/app";
import { sb } from "@/lib/supabase";
import { useA } from "@/lib/i18n-admin";
import type { AdminWidget } from "@/lib/widgets";
import { addWidget, connectWidgets, disconnectWidgets, refreshWidgets, widgetInfo } from "@/lib/widgetsDevice";
import { useLang } from "./Lang";
import { WidgetsIcon } from "./Icons";
import { Switch } from "./WhatsAppAdmin";

type Device = { id: string; name: string; login: string; this: boolean; names: boolean; money: boolean };
const ASKED = "emily-widgets-asked";
const KINDS: [AdminWidget, string, string][] = [
  ["today", "Today", "Bookings of the day and the next ones"],
  ["attention", "To look at", "WhatsApp, bookings to check, orders"],
  ["week", "7 days", "How full each day is"],
  ["team", "Team", "Who works and who has a gap"],
  ["visits", "Website", "Visitors and new bookings"],
];

// Admin, only inside the app: connects this phone's home screen widgets. The settings are the device's own,
// because the salon shares one login (salon.site_widget_* in the database).
export function WidgetSettings({ money }: { money: boolean }) {
  const c = sb()!; const a = useA(); const lang = useLang() === "en" ? "en" as const : "el" as const;
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [canAdd, setCanAdd] = useState(false);
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const [note, setNote] = useState(""); const [name, setName] = useState("");

  const load = useCallback(async () => {
    const info = await widgetInfo();
    if (!info?.admin) return; // not the app, or a version without the admin widgets: no button
    const { data, error } = await c.rpc("site_widget_state", { p_id: info.id || null });
    if (error) return;
    const list = data as Device[], mine = list.find((d) => d.this);
    if (info.id && !mine) await disconnectWidgets().catch(() => {}); // removed from another device
    else if (mine) void refreshWidgets();
    setCanAdd(info.canAdd); setDevices(list); setName(mine?.name ?? "");
    // The phone lists the admin widgets only after "Turn on", so the panel opens by itself once.
    if (!mine) try { if (!localStorage.getItem(ASKED)) { localStorage.setItem(ASKED, "1"); setOpen(true); } } catch { /* no storage: the button is still there */ }
  }, [c]);
  useEffect(() => { void load(); }, [load]);

  if (!devices) return null;
  const mine = devices.find((d) => d.this), others = devices.filter((d) => !d.this);
  async function run(work: () => Promise<void>) {
    setBusy(true); setNote("");
    try { await work(); } catch { setNote(a("Couldn't save. Please try again.")); }
    setBusy(false);
  }
  const connect = () => run(async () => { await connectWidgets(lang); await load(); });
  const change = (set: Partial<Device>) => run(async () => {
    const { data, error } = await c.rpc("site_widget_set", { p_id: mine!.id, p_set: { ...set, lang } });
    if (error) throw error;
    setDevices(data as Device[]); void refreshWidgets();
  });
  const remove = (d: Device) => run(async () => {
    if (d.this) await disconnectWidgets();
    else { const { error } = await c.rpc("site_widget_remove", { p_id: d.id }); if (error) throw error; }
    await load();
  });

  return (
    <>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="btn-ghost gap-2 !px-3.5 sm:!px-6"><WidgetsIcon size={20} /><span>Widgets</span></button>
      {open && <section className="card grid w-full max-w-3xl gap-4 p-6" aria-busy={busy}>
        <h2 className="font-display text-xl">{a("Widgets on this device")}</h2>
        {!mine ? <>
          <p className="text-muted">{a("The salon's numbers on the home screen, without opening the app. Anyone who sees the screen can read them, so clients' names and amounts are off at first.")}</p>
          <button type="button" onClick={connect} disabled={busy} className="btn-primary w-fit disabled:opacity-50">{a("Turn on")}</button>
        </> : <>
          {!canAdd && <ol className="grid list-decimal gap-1 pl-5">
            <li>{a("Press and hold an empty spot on the home screen.")}</li>
            <li>{appPlatform() === "ios" ? a("Tap Edit, then Add Widget, and look for Emily.") : a("Tap Widgets and look for Emily.")}</li>
            <li>{a("Pick a widget and its size.")}</li>
          </ol>}
          <ul className="grid gap-2">{KINDS.map(([k, title, text]) => <li key={k} className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-2">
            <span className="min-w-0"><span className="block font-medium">{a(title)}</span><span className="block text-sm text-muted">{a(text)}</span></span>
            {canAdd && <button type="button" onClick={() => void addWidget(k)} className="btn-ghost min-h-11">{a("Add")}</button>}
          </li>)}</ul>
          <Switch on={mine.names} disabled={busy} onClick={() => change({ names: !mine.names })} title={a("Clients' first names")} text={a("Shown next to the time of each booking.")} />
          {money && <Switch on={mine.money} disabled={busy} onClick={() => change({ money: !mine.money })} title={a("Amounts")} text={a("The value of the day's and the week's bookings.")} />}
          <label className="grid gap-1.5 font-medium">{a("Whose device is this?")}
            <input className="input" maxLength={40} placeholder={a("For example: Emily's phone")} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() !== mine.name && change({ name })} />
          </label>
          <button type="button" onClick={() => remove(mine)} disabled={busy} className="btn-ghost w-fit disabled:opacity-50">{a("Turn off here")}</button>
        </>}
        {note && <p role="status" className="text-accent">{note}</p>}
        {others.length > 0 && <div className="grid gap-2 border-t border-line pt-4">
          <h3 className="font-medium">{a("Other devices")}</h3>
          {others.map((d) => <div key={d.id} className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-2">
            <span className="min-w-0 break-words">{d.name || a("No name")} <span className="text-muted">· {d.login}</span></span>
            <button type="button" onClick={() => remove(d)} disabled={busy} className="btn-ghost min-h-11">{a("Remove")}</button>
          </div>)}
        </div>}
      </section>}
    </>
  );
}
