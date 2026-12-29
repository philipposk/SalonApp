"use client";
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useA } from "@/lib/i18n-admin";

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
    <button type="button" onClick={async () => { await sb()?.auth.signOut({ scope: "local" }); onDone(); }}
      className="mt-2 border-t border-line px-2 pb-3 pt-5 text-left text-base text-accent">{a("Sign out")}</button>
  );
}
