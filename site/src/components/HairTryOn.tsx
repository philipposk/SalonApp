"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { haircutColours, hairStyles, type HairStyle } from "@/lib/tryon";
import { haircutColourSession, type HairColour, type HairColourSession } from "@/lib/hairColour";
import { HairColourPreview, HairShadeButtons } from "./HairColourPreview";
import { PhotoPicker, loadImage } from "./PhotoPicker";
import { useGreekAddress, useLang, useTryOnT } from "./Lang";
import { nameOf } from "@/lib/tryonText";

const LiveHairPreview = dynamic(() => import("./LiveHairPreview").then((m) => m.LiveHairPreview), { ssr: false });
const cuts = hairStyles.filter((s) => !["balayage", "copper", "platinum"].includes(s.id));
const copy = {
  en: {
    haircut: "Haircut", live: "Live", colour: "Colour", mode: "Hair try-on mode",
    unavailable: "AI haircuts are off for now.", loading: "Checking…", useColour: "Try colour",
    consentChanged: "The image provider changed. Please review and confirm the new consent.",
    title: "Try a haircut", styling: "Creating your preview…", result: "Haircut preview",
    consent: "I agree to send my photo to Vercel AI Gateway and Google to create my haircut preview.",
    privacy: "Privacy policy", make: "Preview haircut", noTries: "The haircut preview limit has been reached.",
    before: "Before", after: "After", compare: "Compare",
    optionalColour: "Colour", keepColour: "Keep my colour", retryCap: "Check again",
    freeColour: "Try colours on this cut (free)", resetColour: "Restore AI colour",
    colouring: "Applying colour…", noLocalColour: "Couldn’t find the hair reliably. The haircut is unchanged.",
    dayCap: "The salon’s daily haircut limit has been reached.", visitorCap: "Your connection has reached today’s limit.", monthCap: "The salon’s monthly haircut limit has been reached.",
    refused: "Try a clear, front-facing photo in good light.", busy: "The preview couldn't be made. Try again later.",
    first: "Use a front-facing photo with all of your hair visible.",
  },
  el: {
    haircut: "Κούρεμα", live: "Ζωντανά", colour: "Χρώμα", mode: "Επιλογές δοκιμής μαλλιών",
    unavailable: "Τα κουρέματα AI δεν είναι ενεργά ακόμα.", loading: "Έλεγχος…", useColour: "Δοκιμή χρώματος",
    consentChanged: "Ο πάροχος άλλαξε. Διαβάστε και επιβεβαιώστε τη νέα συγκατάθεση.",
    title: "Δοκιμάστε ένα κούρεμα", styling: "Ετοιμάζουμε τη δοκιμή…", result: "Προεπισκόπηση κουρέματος",
    consent: "Συμφωνώ να σταλεί η φωτογραφία μου σε Vercel AI Gateway και Google για τη δοκιμή κουρέματος.",
    privacy: "Πολιτική απορρήτου", make: "Δοκιμή κουρέματος", noTries: "Έχει εξαντληθεί το όριο δοκιμών κουρέματος.",
    before: "Πριν", after: "Μετά", compare: "Σύγκριση",
    optionalColour: "Χρώμα", keepColour: "Το χρώμα μου", retryCap: "Έλεγχος ξανά",
    freeColour: "Δοκιμή χρώματος στο κούρεμα (δωρεάν)", resetColour: "Επαναφορά χρώματος",
    colouring: "Εφαρμογή χρώματος…", noLocalColour: "Δεν εντοπίσαμε καθαρά τα μαλλιά. Το κούρεμα έμεινε όπως ήταν.",
    dayCap: "Το σαλόνι έφτασε το ημερήσιο όριο κουρεμάτων.", visitorCap: "Η σύνδεσή σου έφτασε το σημερινό όριο.", monthCap: "Το σαλόνι έφτασε το μηνιαίο όριο κουρεμάτων.",
    refused: "Δοκιμάστε μια καθαρή, μετωπική φωτογραφία με καλό φωτισμό.", busy: "Η δοκιμή δεν ολοκληρώθηκε. Προσπαθήστε αργότερα.",
    first: "Χρησιμοποιήστε μια μετωπική φωτογραφία όπου φαίνονται όλα τα μαλλιά σας.",
  },
};

type Info = { enabled: boolean; left: number; policy?: string; reason?: "cap" | "visitor" | "month_cap" };

function providerConsent(policy: string | undefined, lang: "en" | "el"): string | null {
  if (policy === "gateway-v1") return copy[lang].consent;
  const match = /^(openai|openrouter)-(standard|zdr)(?:\+openai-(standard|zdr))?-v1$/.exec(policy ?? "");
  if (!match || (match[1] === "openai" && match[3])) return null;
  const aiStandard = (match[1] === "openai" && match[2] === "standard") || match[3] === "standard";
  const routerStandard = match[1] === "openrouter" && match[2] === "standard";
  const names = match[1] === "openai" ? "OpenAI" : "OpenRouter / Black Forest Labs";
  if (lang === "el") {
    return `Συμφωνώ να σταλεί η φωτογραφία μου σε ${names}${match[3] ? " ή, αν δεν μπορεί να γίνει εκεί η δοκιμή, σε OpenAI" : ""} για προεπισκόπηση κουρέματος.${aiStandard ? " Η OpenAI μπορεί να κρατήσει δεδομένα για έως 30 ημέρες για έλεγχο κατάχρησης, με εξαιρέσεις." : ""}${routerStandard ? " Οι πάροχοι μπορεί να κρατήσουν δεδομένα σύμφωνα με την πολιτική τους." : ""}`;
  }
  return `I agree to send my photo to ${names}${match[3] ? " or, if that provider cannot take the request, OpenAI" : ""} to preview a haircut.${aiStandard ? " OpenAI may keep data for up to 30 days for abuse monitoring, with exceptions." : ""}${routerStandard ? " The providers may retain data under their privacy policies." : ""}`;
}
type Mode = "style" | "colour" | "live";
type CompareView = "compare" | "before" | "after";

/** Both providers return a square. Fit the full photo without cropping or stretching. */
function fitHairPhoto(input: HTMLCanvasElement): HTMLCanvasElement {
  if (input.width === input.height) return input;
  const canvas = document.createElement("canvas");
  const side = Math.max(input.width, input.height);
  canvas.width = canvas.height = side;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Missing photo canvas");
  context.fillStyle = "#242126";
  context.fillRect(0, 0, side, side);
  context.drawImage(input, Math.floor((side - input.width) / 2), Math.floor((side - input.height) / 2));
  return canvas;
}

/** Build the shared file locally and synchronously so mobile keeps the tap's activation. */
function previewFile(data: string, name: string): File | null {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(data);
  if (!match) return null;
  try {
    const bytes = Uint8Array.from(atob(match[2]), (char) => char.charCodeAt(0));
    return new File([bytes], name, { type: match[1] });
  } catch { return null; }
}

function ComparisonPhoto({ image, label, alt }: { image: string; label: string; alt: string }) {
  return (
    <figure className="min-w-0 overflow-hidden rounded-xl2 border border-line bg-soft">
      <figcaption className="border-b border-line px-3 py-2 text-center text-xs font-medium sm:text-sm">{label}</figcaption>
      <img src={image} alt={alt} className="block aspect-square w-full object-contain" />
    </figure>
  );
}

export function HairTryOn({ hairServices, initialMode = "style", liveEnabled = false, visible = true }: { hairServices: string[]; initialMode?: Mode; liveEnabled?: boolean; visible?: boolean }) {
  const lang = useLang();
  const t = useTryOnT();
  const address = useGreekAddress();
  const c = lang === "el" && address === "singular" ? {
    ...copy.el,
    title: "Δοκίμασε ένα κούρεμα",
    consentChanged: "Ο πάροχος άλλαξε. Διάβασε και επιβεβαίωσε τη νέα συγκατάθεση.",
    refused: "Δοκίμασε μια καθαρή, μετωπική φωτογραφία με καλό φωτισμό.",
    busy: "Η δοκιμή δεν ολοκληρώθηκε. Προσπάθησε αργότερα.",
    first: "Χρησιμοποίησε μια μετωπική φωτογραφία, με όλα τα μαλλιά σου ορατά.",
  } : copy[lang];
  const [mode, setMode] = useState<Mode>(initialMode === "style" ? "colour" : initialMode);
  useEffect(() => {
    if (new URL(window.location.href).searchParams.get("mode") === "style") setMode("style");
  }, []);
  const [info, setInfo] = useState<Info | null>(null);
  const [photo, setPhoto] = useState("");
  const [selected, setSelected] = useState(cuts[0].id);
  const [colour, setColour] = useState<string>("");
  const [results, setResults] = useState<Record<string, string>>({});
  const [coloured, setColoured] = useState<Record<string, { image: string; id: HairColour["id"] }>>({});
  const [colourPanel, setColourPanel] = useState<string | null>(null);
  const [colourWork, setColourWork] = useState<ReadonlySet<string>>(() => new Set());
  const [colourError, setColourError] = useState<string | null>(null);
  const colourSessions = useRef(new Map<string, Promise<HairColourSession>>());
  const colourInFlight = useRef(new Set<string>());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [consent, setConsent] = useState(false);
  const [view, setView] = useState<CompareView>("compare");
  const photoGen = useRef(0);
  const inFlight = useRef(false);

  const active = cuts.find((s) => s.id === selected)!;
  const hn = (s: HairStyle) => nameOf(t, `hair:${s.id}`, s.name);
  const variant = `${selected}:${colour}`;
  const generated = results[variant];
  const localColour = coloured[variant];
  const preview = localColour?.image ?? generated;
  const shownColour = localColour?.id ?? colour;
  const tint = haircutColours.find((option) => option.id === colour);
  const shownTint = haircutColours.find((option) => option.id === shownColour);
  const tintName = tint ? (lang === "el" ? tint.nameEl : tint.name) : c.keepColour;
  const capMessage = info?.reason === "cap" ? c.dayCap : info?.reason === "visitor" ? c.visitorCap : info?.reason === "month_cap" ? c.monthCap : c.noTries;
  const consentText = providerConsent(info?.policy, lang);
  const bookings = active.id === "updo" && hairServices.includes("coiffure") ? "coiffure" : hairServices.includes("haircut") ? "haircut" : null;

  useEffect(() => () => { photoGen.current++; }, []);

  useEffect(() => {
    if (!visible || mode !== "style" || info) return;
    const controller = new AbortController();
    fetch("/api/try-on", { signal: controller.signal, cache: "no-store" })
      .then(async (r) => { if (!r.ok) throw new Error(); return r.json() as Promise<Info>; })
      .then((result) => { if (!controller.signal.aborted) setInfo(result); })
      .catch(() => { if (!controller.signal.aborted) setInfo({ enabled: false, left: 0 }); });
    return () => controller.abort();
  }, [visible, mode, info]);

  function changeMode(next: Mode) {
    setMode(next);
    if (mode !== "style" && next === "style") setInfo(null);
    const url = new URL(location.href);
    url.searchParams.set("mode", next);
    history.replaceState(null, "", url);
  }

  async function onFile(file: File) {
    if (inFlight.current) return;
    const gen = ++photoGen.current;
    colourSessions.current.clear(); colourInFlight.current.clear();
    setColoured({}); setColourPanel(null); setColourWork(new Set()); setColourError(null);
    setError(""); setPhoto(""); setResults({}); setView("compare");
    setConsent(false); setBusy(false);
    try {
      const canvas = await loadImage(file, 768);
      if (gen === photoGen.current) setPhoto(fitHairPhoto(canvas).toDataURL("image/jpeg", 0.9));
    } catch { if (gen === photoGen.current) setError(t.errPhoto); }
  }

  async function runPreview() {
    if (!visible || mode !== "style" || !photo || !consent || !consentText || inFlight.current || !info?.left || preview) return;
    // One id per deliberate AI dispatch. Free on-device colour never enters this function.
    const requestId = globalThis.crypto?.randomUUID?.();
    inFlight.current = true;
    const gen = photoGen.current;
    setBusy(true); setError(""); setView("compare"); setConsent(false);
    try {
      const r = await fetch("/api/try-on", {
        method: "POST",
        headers: { "content-type": "application/json", ...(requestId ? { "Idempotency-Key": requestId } : {}) },
        body: JSON.stringify({ kind: "hair", style: selected, ...(colour ? { colour } : {}), image: photo, consent: true, policy: info.policy }),
      });
      const result = await r.json();
      if (typeof result.left === "number") setInfo((old) => old && { ...old, left: result.left });
      if (gen !== photoGen.current) return;
      if (!r.ok && result.error === "consent_required") {
        setConsent(false);
        try {
          const updated = await fetch("/api/try-on", { cache: "no-store" });
          if (!updated.ok) throw new Error();
          const policy = await updated.json() as Info;
          if (gen === photoGen.current) {
            setInfo(policy);
            setError(!policy.enabled || !providerConsent(policy.policy, lang) ? c.unavailable : c.consentChanged);
          }
        } catch { if (gen === photoGen.current) setInfo({ enabled: false, left: 0 }); }
        return;
      }
      if (!r.ok || typeof result.image !== "string") {
        setError(r.status === 422 ? c.refused : r.status === 429 ? c.noTries : c.busy);
        return;
      }
      setResults((old) => ({ ...old, [variant]: result.image }));
    } catch { if (gen === photoGen.current) setError(c.busy); }
    finally {
      inFlight.current = false;
      if (gen === photoGen.current) setBusy(false);
    }
  }

  async function recolour(shade: HairColour) {
    if (!generated || colourInFlight.current.has(variant)) return;
    const gen = photoGen.current;
    colourInFlight.current.add(variant);
    setColourError(null); setColourWork((current) => new Set(current).add(variant));
    try {
      let session = colourSessions.current.get(variant);
      if (!session) {
        session = haircutColourSession(generated).catch((error) => {
          if (gen === photoGen.current) colourSessions.current.delete(variant);
          throw error;
        });
        colourSessions.current.set(variant, session);
      }
      const image = await (await session).paint(shade);
      if (gen !== photoGen.current) return;
      if (!image) { setColourError(variant); return; }
      setColoured((old) => ({ ...old, [variant]: { image, id: shade.id } }));
    } catch { if (gen === photoGen.current) setColourError(variant); }
    finally {
      if (gen === photoGen.current) {
        colourInFlight.current.delete(variant);
        setColourWork((current) => { const next = new Set(current); next.delete(variant); return next; });
      }
    }
  }

  const filename = `emily-hair-${selected}${shownColour ? `-${shownColour}` : ""}.${preview?.startsWith("data:image/webp") ? "webp" : preview?.startsWith("data:image/jpeg") ? "jpg" : "png"}`;
  const nativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof navigator.canShare === "function";
  function sharePreview() {
    const file = preview && previewFile(preview, filename);
    if (!file || !nativeShare || !navigator.canShare({ files: [file] })) return;
    void navigator.share({ files: [file] }).catch(() => {});
  }

  const available = !!info?.enabled && !!consentText;
  const left = info?.left ?? 0;
  const modes: Mode[] = liveEnabled ? ["colour", "style", "live"] : ["colour", "style"];
  const currentMode = modes.includes(mode) ? mode : "colour";

  return (
    <div className="space-y-3 sm:space-y-4">
      <div role="group" aria-label={c.mode} className="flex flex-wrap justify-center gap-2">
        {modes.map((value) => (
          <button key={value} type="button" aria-pressed={currentMode === value} onClick={() => changeMode(value)}
            className={currentMode === value ? "btn-primary !py-2" : "btn-ghost !py-2"}>{value === "style" ? c.haircut : value === "live" ? c.live : c.colour}</button>
        ))}
      </div>
      {liveEnabled && visible && currentMode === "live" && <LiveHairPreview />}
      <section hidden={currentMode !== "style"} aria-label={c.title}>
        {!preview && (!available || !info) ? (
          <div className="grid min-h-40 place-items-center rounded-[1.65rem] border border-line bg-surface px-6 py-7 text-center">
            <div className="space-y-3">
              <p role="status" className="text-sm text-muted">{info ? c.unavailable : c.loading}</p>
              <button type="button" className="btn-ghost min-h-11" onClick={() => changeMode("colour")}>{c.useColour}</button>
            </div>
          </div>
        ) : (
          <div className={preview ? "space-y-5" : "grid gap-6 lg:grid-cols-[1.2fr_1fr] [&>*]:min-w-0"}>
            <div>
              {photo ? preview ? (
                <div className="mx-auto max-w-3xl">
                  <div role="group" aria-label={c.compare} className="mb-3 flex flex-wrap justify-center gap-2">
                    {(["compare", "before", "after"] as const).map((value) => (
                      <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}
                        className={view === value ? "btn-primary !px-3 !py-2 !text-xs" : "btn-ghost !px-3 !py-2 !text-xs"}>
                        {c[value]}
                      </button>
                    ))}
                  </div>
                  <div className={view === "compare" ? "grid grid-cols-2 items-start gap-2 sm:gap-4" : "mx-auto max-w-lg"}>
                    {view !== "after" && <ComparisonPhoto image={photo} label={c.before} alt={t.yourPhoto} />}
                    {view !== "before" && <ComparisonPhoto image={preview} label={c.after} alt={`${c.result}: ${hn(active)}${shownTint ? `, ${lang === "el" ? shownTint.nameEl : shownTint.name}` : ""}`} />}
                  </div>
                </div>
              ) : (
                <div className="relative overflow-hidden rounded-xl2 border border-line bg-soft">
                  <img src={photo} alt={t.yourPhoto} className="mx-auto block max-h-[65vh] max-w-full object-contain" />
                  {busy && <div role="status" className="absolute inset-0 grid place-items-center bg-bg/70 backdrop-blur-sm"><span>{c.styling}</span></div>}
                </div>
              ) : left <= 0 ? (
                <div className="grid min-h-40 content-center justify-items-center gap-2 rounded-2xl border border-line bg-surface px-5 py-5 text-center">
                  <p role="status" className="text-sm text-muted">{capMessage}</p>
                  <button type="button" className="btn-ghost min-h-11" onClick={() => setInfo(null)}>{c.retryCap}</button>
                </div>
              ) : <PhotoPicker onFile={onFile} title={t.addSelfie} tip={c.first} />}
              {photo && <div className={preview ? "mt-3 flex flex-wrap justify-center gap-2" : "mt-3 flex flex-wrap gap-2"}>
                <fieldset disabled={busy}><PhotoPicker compact onFile={onFile} title={t.newPhoto} /></fieldset>
                {preview && <a href={preview} download={filename}
                  className="btn-ghost !py-2">{t.save}</a>}
                {preview && nativeShare && <button type="button" className="btn-ghost !py-2" onClick={sharePreview}>{t.share}</button>}
                {generated && <button type="button" aria-expanded={colourPanel === variant} className="btn-ghost min-h-11 !py-2"
                  onClick={() => { setColourPanel((open) => open === variant ? null : variant); if (view === "before") setView("compare"); }}>{c.freeColour}</button>}
              </div>}
              {generated && colourPanel === variant && <div className="mx-auto mt-3 max-w-md space-y-2">
                <HairShadeButtons chosen={localColour?.id ?? tint?.id} busy={colourWork.has(variant)} onPick={(shade) => {
                  if (view === "before") setView("compare");
                  void recolour(shade);
                }} />
                {localColour && <button type="button" className="btn-ghost" disabled={colourWork.has(variant)} onClick={() => {
                  setColoured((old) => { const next = { ...old }; delete next[variant]; return next; });
                  setColourError(null);
                }}>{c.resetColour}</button>}
                {colourWork.has(variant) && <p role="status" className="text-sm text-muted">{c.colouring}</p>}
                {colourError === variant && <p role="alert" className="text-sm text-accent">{c.noLocalColour}</p>}
              </div>}
            </div>
            <div className={preview ? "mx-auto max-w-3xl" : undefined}>
              <fieldset disabled={busy}>
                <legend className="mb-2 text-sm font-medium">{t.pickStyle}</legend>
                <div className={preview ? "grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4" : "grid grid-cols-2 gap-2"}>
                  {cuts.map((s) => <label key={s.id}
                    className={`card flex cursor-pointer items-start gap-2 p-2.5 text-sm focus-within:ring-2 focus-within:ring-accent/30 ${selected === s.id ? "!border-accent" : ""}`}>
                    <input type="radio" name="haircut" value={s.id} checked={selected === s.id}
                      onChange={() => { setSelected(s.id); setView("compare"); setError(""); setConsent(false); }} className="mt-1 accent-accent" />
                    <span className="font-medium">{hn(s)}</span>
                  </label>)}
                </div>
              </fieldset>
              {!preview && <fieldset disabled={busy} className="mt-4 min-w-0">
                <legend className="mb-1 text-sm font-medium">{c.optionalColour}</legend>
                <div className="flex flex-wrap gap-1">
                  {[{ id: "", hex: "", name: c.keepColour, nameEl: c.keepColour }, ...haircutColours].map((option) => {
                    const label = lang === "el" ? option.nameEl : option.name;
                    return <label key={option.id} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full focus-within:ring-2 focus-within:ring-accent">
                      <input type="radio" name="haircut-colour" value={option.id} checked={colour === option.id} aria-label={label}
                        className="sr-only" onChange={() => { setColour(option.id); setView("compare"); setError(""); setConsent(false); }} />
                      <span aria-hidden="true" className={`size-8 rounded-full border border-line ${colour === option.id ? "ring-2 ring-accent ring-offset-2 ring-offset-bg" : ""}`}
                        style={{ background: option.hex || "linear-gradient(135deg, rgb(var(--soft)) 48%, rgb(var(--muted)) 49%, rgb(var(--muted)) 52%, rgb(var(--soft)) 53%)" }} />
                    </label>;
                  })}
                </div>
                <p className="mt-1 text-xs text-muted">{tintName}</p>
              </fieldset>}
              {photo && !preview && left > 0 && <label className="mt-4 flex items-start gap-2 text-xs text-muted">
                <input type="checkbox" checked={consent} disabled={busy} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-accent" />
                <span>{consentText} <Link href="/privacy" className="underline">{c.privacy}</Link></span>
              </label>}
              {!preview && (left > 0 || busy) && <button type="button" className="btn-primary mt-3 disabled:opacity-50" onClick={runPreview}
                disabled={!photo || !consent || busy || left <= 0}>{c.make}</button>}
              {left <= 0 && photo && !preview && <p role="status" className="mt-2 text-xs text-muted">{capMessage}</p>}
              {preview && bookings && <Link href={`/book?${new URLSearchParams({ service: bookings, hairLook: shownColour ? `${selected}.${shownColour}` : selected }).toString()}`} className="btn-ghost mt-3">{t.book}</Link>}
              {error && <p role="alert" className="mt-3 text-sm text-accent">{error}</p>}
            </div>
          </div>
        )}
      </section>
      <div hidden={currentMode !== "colour"}><HairColourPreview canBook={hairServices.includes("haircut")} /></div>
    </div>
  );
}
