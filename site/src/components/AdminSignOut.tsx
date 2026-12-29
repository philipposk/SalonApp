"use client";
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { currentPush } from "@/lib/push/device";
import { disconnectWidgets } from "@/lib/widgetsDevice";
import { useA } from "@/lib/i18n-admin";

// A phone that signed out must not keep getting clients' names, nor show the salon's numbers on its home screen. Signing out never waits long for it.
async function stopPush() {
  const push = (async () => { const s = await currentPush(); if (s) await s.unsubscribe(); })().catch(() => {});
  await Promise.race([Promise.all([push, disconnectWidgets().catch(() => {})]), new Promise((r) => setTimeout(r, 3000))]);
}

// Last item of the site menu on /admin, shown only while someone is signed in.
export function AdminSignOut({ onDone }: { onDone: () => void }) {
  const a = useA();
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    const c = sb(); if (!c) return;
    c.auth.getSession().then(({ data }) => setSignedIn(Boolean(data.session)));
    const { data } = c.auth.onAuthStateChange((_e, s) => setSignedIn(Boolean(s)));
    return () => data.subscription.unsubscribe();
  }, []);
  if (!signedIn) return null;
  return (
    <button type="button" onClick={async () => { await stopPush(); await sb()?.auth.signOut({ scope: "local" }); onDone(); }}
      className="mt-2 border-t border-line px-2 pb-3 pt-5 text-left text-base text-accent">{a("Sign out")}</button>
  );
}
