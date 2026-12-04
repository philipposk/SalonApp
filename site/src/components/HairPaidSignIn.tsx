"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { sb } from "@/lib/supabase";
import { useLang } from "./Lang";

const COOLDOWN_MS = 60_000;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const codePattern = /^\d{6,8}$/;

const copy = {
  en: {
    title: "Verify your email", message: "Sign in to unlock more previews.",
    email: "Email", code: "Email code", codeHint: "Enter the one-time code we sent to your email.",
    send: "Send a code", resend: "Resend code", wait: (seconds: number) => `Try again in ${seconds}s`,
    sending: "Sending…", verifying: "Checking…", verify: "Verify code",
    other: "Use a different email", cancel: "Cancel",
    badAddress: "Enter a valid email address.", failedSend: "Couldn’t send a code. Wait a minute and try again.",
    badCode: "That code didn’t work. Check it or request a new one.",
  },
  el: {
    title: "Επιβεβαίωσε το email σου", message: "Συνδέσου για περισσότερες δοκιμές.",
    email: "Email", code: "Κωδικός email", codeHint: "Βάλε τον κωδικό μίας χρήσης που σου στείλαμε.",
    send: "Στείλε κωδικό", resend: "Στείλε ξανά τον κωδικό", wait: (seconds: number) => `Δοκίμασε ξανά σε ${seconds}″`,
    sending: "Αποστολή…", verifying: "Έλεγχος…", verify: "Επιβεβαίωσε τον κωδικό",
    other: "Χρησιμοποίησε άλλο email", cancel: "Άκυρο",
    badAddress: "Γράψε μια έγκυρη διεύθυνση email.", failedSend: "Ο κωδικός δεν στάλθηκε. Περίμενε ένα λεπτό και δοκίμασε ξανά.",
    badCode: "Ο κωδικός δεν ισχύει. Έλεγξέ τον ή ζήτησε νέο.",
  },
};

type HairPaidSignInProps = {
  /** The shared Supabase client holds the verified session; pass no profile data to callers. */
  onVerified: () => void;
  onCancel?: () => void;
};

// Deliberately not connected to any preview flow yet.
export function HairPaidSignIn({ onVerified, onCancel }: HairPaidSignInProps) {
  const t = copy[useLang()];
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const focusOnStep = useRef(false);
  const alive = useRef(false);
  const pending = useRef(false);
  const nextSend = useRef(0);
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [remaining, setRemaining] = useState(0);
  const [working, setWorking] = useState<"send" | "verify" | null>(null);
  const [error, setError] = useState("");
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  useEffect(() => {
    if (focusOnStep.current) {
      focusOnStep.current = false;
      field.current?.focus();
    }
  }, [sentTo]);

  const cooling = remaining > 0;
  useEffect(() => {
    if (!cooling) return;
    const update = () => setRemaining(Math.max(0, Math.ceil((nextSend.current - Date.now()) / 1000)));
    const timer = window.setInterval(update, 500);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [cooling]);

  async function send() {
    if (verified || pending.current || Date.now() < nextSend.current) return;
    const address = sentTo ?? email.trim().toLowerCase();
    if (!emailPattern.test(address) || address.length > 254) { setError(t.badAddress); return; }
    pending.current = true;
    nextSend.current = Date.now() + COOLDOWN_MS;
    setRemaining(COOLDOWN_MS / 1000);
    setWorking("send");
    setError("");
    try {
      const client = sb();
      if (!client) throw new Error();
      const { error: sendError } = await client.auth.signInWithOtp({ email: address, options: { shouldCreateUser: true } });
      if (sendError) throw sendError;
      if (alive.current) {
        setCode("");
        if (sentTo === null) focusOnStep.current = true;
        setSentTo(address);
      }
    } catch {
      if (alive.current) setError(t.failedSend);
    } finally {
      pending.current = false;
      if (alive.current) setWorking(null);
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!sentTo) { await send(); return; }
    if (verified || pending.current || !codePattern.test(code)) return;
    pending.current = true;
    setWorking("verify");
    setError("");
    let success = false;
    try {
      const client = sb();
      if (!client) throw new Error();
      const { data, error: verifyError } = await client.auth.verifyOtp({ email: sentTo, token: code, type: "email" });
      if (verifyError || !data.session) throw new Error();
      success = true;
    } catch {
      if (alive.current) setError(t.badCode);
    } finally {
      pending.current = false;
      if (alive.current) setWorking(null);
    }
    if (success && alive.current) {
      setVerified(true);
      onVerified();
    }
  }

  const busy = working !== null || verified;
  return (
    <section aria-labelledby={`${id}-title`} className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <div>
        <h2 id={`${id}-title`} className="font-medium">{t.title}</h2>
        <p className="text-sm text-muted">{t.message}</p>
      </div>
      <form className="grid gap-3" onSubmit={(e) => void submit(e)} aria-busy={busy}>
        {sentTo ? (
          <label className="grid gap-1 text-sm">
            <span>{t.code}</span>
            <input ref={field} key="code" className="input tracking-widest" type="text" inputMode="numeric"
              autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 8))}
              aria-describedby={`${id}-hint`} disabled={busy} required />
            <span id={`${id}-hint`} className="text-xs text-muted">{t.codeHint}</span>
          </label>
        ) : (
          <label className="grid gap-1 text-sm">
            <span>{t.email}</span>
            <input ref={field} key="email" className="input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none"
              spellCheck={false} maxLength={254} required disabled={busy} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        )}
        <button type="submit" className="btn-primary min-h-11 disabled:opacity-60"
          disabled={busy || (sentTo ? !codePattern.test(code) : cooling)}>
          {working === "send" && !sentTo ? t.sending : working === "verify" ? t.verifying : sentTo ? t.verify : cooling ? t.wait(remaining) : t.send}
        </button>
        {(sentTo || onCancel) && (
          <div className="flex flex-wrap gap-x-4 text-sm">
            {sentTo && <>
              <button type="button" className="min-h-11 text-accent disabled:text-muted" disabled={busy || cooling} onClick={() => void send()}>
                {working === "send" ? t.sending : cooling ? t.wait(remaining) : t.resend}
              </button>
              <button type="button" className="min-h-11 text-muted disabled:opacity-60" disabled={busy} onClick={() => {
                focusOnStep.current = true;
                setSentTo(null); setCode(""); setError("");
              }}>{t.other}</button>
            </>}
            {onCancel && <button type="button" className="min-h-11 text-muted disabled:opacity-60" disabled={busy} onClick={onCancel}>{t.cancel}</button>}
          </div>
        )}
        {error && <p role="alert" className="text-sm text-accent">{error}</p>}
      </form>
    </section>
  );
}
