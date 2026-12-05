"use client";
import { useState } from "react";
import { GRID_LOOK_IDS, defaultHairCatalog, HAIR_CATALOG_MAX, HAIR_CATALOG_NAME_MAX, HAIR_DESCRIPTION_MAX, normalizeHairCatalogName, normalizeHairDescription, parseHairCatalog, type HairCatalogItem, type SalonHairCatalogItem } from "@/lib/hairCustomCatalog";
import { HairCatalogConflict, mergeHairCatalog, reorderHairCatalog } from "@/lib/hairCatalogAdmin";
import { gridLook, layout } from "@/lib/hairGrid";
import { normalizeHairGridSettings } from "@/lib/hairGridSettings";
import { nameOf } from "@/lib/tryonText";
import { sb } from "@/lib/supabase";
import { SettingsConflict, updateSiteSettings } from "@/lib/updateSiteSettings";
import { useLang, useTryOnT } from "./Lang";

const button = "btn-ghost min-h-11";
type Draft = { id: SalonHairCatalogItem["id"] | null; name: string; description: string };
export function HairCatalogAdmin({ initial, grid, visitorCustom }: { initial: unknown; grid: unknown; visitorCustom?: boolean }) {
  const greek = useLang() === "el", dict = useTryOnT();
  const t = (el: string, en: string) => greek ? el : en;
  const [allow, setAllow] = useState(visitorCustom !== false);
  const [savedAllow, setSavedAllow] = useState(visitorCustom !== false);
  const [observed, setObserved] = useState(initial);
  const [rows, setRows] = useState(() => parseHairCatalog(initial) ?? defaultHairCatalog());
  const [selected, setSelected] = useState<string | null>(null);
  const [editor, setEditor] = useState<Draft | null>(null);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "conflict" | "error">("idle");
  const capacity = layout(normalizeHairGridSettings(grid).defaultSize).lookCount;
  const title = (item: HairCatalogItem) => "name" in item ? item.name : nameOf(dict, "hair:" + item.id, gridLook(item.id).name);
  const pos = rows.findIndex(row => row.id === selected), current = rows[pos];
  const rowsDirty = JSON.stringify(parseHairCatalog(observed)) !== JSON.stringify(rows);
  const dirty = rowsDirty || allow !== savedAllow;
  const busy = status === "saving";
  const hidden = GRID_LOOK_IDS.filter(id => !rows.some(row => row.id === id));
  function change(next: HairCatalogItem[]) { setRows(next); setNote(""); setStatus("idle"); }
  function applyEdit() {
    if (!editor) return;
    const name = normalizeHairCatalogName(editor.name), description = normalizeHairDescription(editor.description);
    if (!name || !description) { setNote(t("Γράψε όνομα και σύντομη περιγραφή για το κούρεμα, χωρίς χρώμα.", "Enter a name and a short description of the cut, without colour.")); return; }
    const item: SalonHairCatalogItem = { id: editor.id ?? `salon-${crypto.randomUUID()}`, name, description };
    const next = editor.id ? rows.map(row => row.id === editor.id ? item : row) : [...rows, item];
    if (!parseHairCatalog({ items: next })) { setNote(t("Χρησιμοποίησε διαφορετικό όνομα και περιγραφή.", "Use a different name and description.")); return; }
    change(next); setSelected(item.id); setEditor(null);
  }
  async function save() {
    const client = sb(); if (!client || busy || editor || !dirty) return;
    setStatus("saving"); setNote("");
    try {
      const next = await updateSiteSettings(client, latest => {
        const merged = rowsDirty ? mergeHairCatalog(latest, observed, rows) : latest;
        return allow !== savedAllow ? { ...merged, hair_visitor_custom: allow } : merged;
      });
      setObserved(next.hair_catalog); setRows(parseHairCatalog(next.hair_catalog) ?? defaultHairCatalog());
      setAllow(next.hair_visitor_custom !== false); setSavedAllow(next.hair_visitor_custom !== false); setStatus("saved");
    } catch (e) { setStatus(e instanceof HairCatalogConflict || e instanceof SettingsConflict ? "conflict" : "error"); }
  }
  return <details className="rounded-xl border border-line p-4 text-sm">
    <summary className="cursor-pointer font-medium">{t("Κατάλογος κουρεμάτων", "Haircut catalog")}</summary>
    <div className="mt-4 grid gap-3">
      <p className="text-muted">{t(`Τα πρώτα ${capacity} είναι προεπιλεγμένα για αυτό το μέγεθος.`, `The first ${capacity} are preselected for the default grid size.`)}</p>
      <fieldset disabled={busy || !!editor} className="grid gap-2">
        <label className="grid gap-1">{t("Σειρά κουρεμάτων", "Style order")}
          <select className="input min-h-11 w-full" value={current?.id ?? ""} onChange={e => setSelected(e.target.value)}>
            <option value="" disabled>{t("Διάλεξε κούρεμα", "Choose a style")}</option>
            {rows.map((row, i) => <option key={row.id} value={row.id}>{i + 1}. {title(row)}</option>)}
          </select>
        </label>
        {current && <div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={pos <= 0} onClick={() => change(reorderHairCatalog(rows, current.id, 0))}>{t("Στην κορυφή", "Move to top")}</button>
          <button type="button" className={button} disabled={pos <= 0} onClick={() => change(reorderHairCatalog(rows, current.id, pos - 1))}>{t("Πάνω", "Move up")}</button>
          <button type="button" className={button} disabled={pos >= rows.length - 1} onClick={() => change(reorderHairCatalog(rows, current.id, pos + 1))}>{t("Κάτω", "Move down")}</button>
          {"name" in current && <button type="button" className={button} onClick={() => { setEditor({ ...current }); setNote(""); }}>{t("Επεξεργασία", "Edit")}</button>}
          <button type="button" className={button} disabled={rows.length <= 1} onClick={() => { change(rows.filter(row => row.id !== current.id)); setSelected(rows[pos + 1]?.id ?? rows[pos - 1]?.id ?? null); }}>
            {"name" in current ? t("Αφαίρεση", "Remove") : t("Απόκρυψη", "Hide")}</button>
        </div>}
        <button type="button" className={button + " justify-self-start"} disabled={rows.length >= HAIR_CATALOG_MAX} onClick={() => { setEditor({ id: null, name: "", description: "" }); setNote(""); }}>{t("+ Νέο κούρεμα", "+ New style")}</button>
        {hidden.length > 0 && <label className="grid gap-1">{t("Επαναφορά κρυμμένου κουρέματος", "Restore hidden style")}
          <select value="" className="input" disabled={rows.length >= HAIR_CATALOG_MAX} onChange={e => {
            const id = hidden.find(x => x === e.target.value); if (id) { change([...rows, { id }]); setSelected(id); }
          }}><option value="" disabled>{t("Διάλεξε κούρεμα", "Choose a style")}</option>
            {hidden.map(id => <option key={id} value={id}>{title({ id })}</option>)}</select></label>}
      </fieldset>
      {editor && <fieldset className="grid gap-2 rounded-xl border border-line p-3">
        <legend className="px-1">{t("Κούρεμα σαλονιού", "Salon style")}</legend>
        <label className="grid gap-1">{t("Δημόσιο όνομα", "Public name")}<input className="input" maxLength={HAIR_CATALOG_NAME_MAX} value={editor.name} onChange={e => setEditor({ ...editor, name: e.target.value })} /></label>
        <label className="grid gap-1">{t("Περιγραφή κουρέματος", "Cut description")}<input className="input" maxLength={HAIR_DESCRIPTION_MAX} placeholder={t("Μακρύ καρέ με απαλά φιλαριστές άκρες", "Collarbone lob with soft, layered ends")} value={editor.description} onChange={e => setEditor({ ...editor, description: e.target.value })} /></label>
        <p className="text-xs text-muted">{t("Δημόσια περιγραφή, χωρίς στοιχεία πελατών ή χρώμα.", "Public description. No client details or colour.")}</p>
        <div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={applyEdit}>{t("Εφαρμογή", "Apply")}</button>
        <button type="button" className={button} onClick={() => { setEditor(null); setNote(""); }}>{t("Άκυρο", "Cancel")}</button></div>
      </fieldset>}
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={allow} disabled={busy || !!editor} onChange={e => { setAllow(e.target.checked); setStatus("idle"); }} />{t("Οι επισκέπτες μπορούν να περιγράφουν δικό τους κούρεμα", "Let visitors describe their own haircut")}</label>
      {note && <span role="alert">{note}</span>}
      <button type="button" className={button + " justify-self-start"} disabled={!dirty || busy || !!editor} onClick={() => void save()}>{busy ? t("Αποθήκευση…", "Saving…") : t("Αποθήκευση καταλόγου", "Save catalog")}</button>
      {status === "saved" && <span role="status">{t("Ο κατάλογος αποθηκεύτηκε.", "Catalog saved.")}</span>}
      {status === "conflict" && <span role="alert">{t("Ο κατάλογος άλλαξε από αλλού. Άνοιξε ξανά την καρτέλα.", "Another admin changed the catalog. Reopen this tab before saving.")}</span>}
      {status === "error" && <span role="alert">{t("Δεν αποθηκεύτηκε. Δοκίμασε ξανά.", "Couldn’t save. Try again.")}</span>}
    </div>
  </details>;
}
