"use client";
import { useEffect, useState } from "react";
import { inApp, native } from "@/lib/app";
import { remindersWanted, turnOffReminders, turnOnReminders } from "@/lib/appReminders";
import { deviceAction } from "@/lib/deviceBookings";
import { useLang } from "./Lang";

/** The reminders switch. Shows only inside the app; asks for permission only when it is tapped. */
export function AppReminders() {
  const el = useLang() === "el"; const lang = el ? "el" as const : "en" as const;
  const [show, setShow] = useState(false); const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false); const [problem, setProblem] = useState<"" | "refused" | "failed">("");
  useEffect(() => {
    if (!inApp()) return;
    setShow(true);
    void native<{ display?: string }>("LocalNotifications", "checkPermissions").then((p) => setOn(remindersWanted() && p?.display === "granted"));
  }, []);
  if (!show) return null;
  async function flip() {
    if (busy) return;
    setBusy(true); setProblem("");
    if (on) { await turnOffReminders(); setOn(false); }
    else { const r = await deviceAction("list"); const got = r.ok && !r.shared ? await turnOnReminders(r.items ?? [], lang) : "failed"; setOn(got === "on"); setProblem(got === "on" ? "" : got); }
    setBusy(false);
  }
  return (
    <div className="card mx-auto mt-6 max-w-md p-5 text-left">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="font-medium">{el ? "Υπενθυμίσεις στο κινητό" : "Reminders on this phone"}</div>
          <p className="mt-1 text-sm text-muted">{el ? "Μία μέρα και 2 ώρες πριν από κάθε ραντεβού." : "One day and 2 hours before each appointment."}</p>
        </div>
        <button type="button" role="switch" aria-checked={on} disabled={busy} onClick={flip} aria-label={el ? "Υπενθυμίσεις στο κινητό" : "Reminders on this phone"}
          className={`relative h-8 w-14 shrink-0 rounded-full border transition ${on ? "border-accent bg-accent" : "border-line bg-soft"}`}>
          <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-surface shadow transition-all ${on ? "left-7" : "left-0.5"}`} />
        </button>
      </div>
      {problem === "failed" && <p role="status" className="mt-3 text-sm text-accent">{el ? "Δεν έγινε. Ελέγξτε τη σύνδεση και δοκιμάστε ξανά." : "That didn't work. Check the connection and try again."}</p>}
      {problem === "refused" && <p role="status" className="mt-3 text-sm text-accent">{el ? "Οι ειδοποιήσεις είναι κλειστές. Μπορούν να ανοίξουν από τις ρυθμίσεις του κινητού, στην εφαρμογή Emily." : "Notifications are off. They can be turned on in the phone's settings, under Emily."}</p>}
    </div>
  );
}
