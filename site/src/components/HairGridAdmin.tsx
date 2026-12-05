"use client";
import { useState } from "react";
import { HAIR_GRID_SIZES, HairGridSettingsConflict, mergeHairGridSettings, normalizeHairGridSettings, parseHairGridSettings, sameHairGridSettings, toggleHairGridSize, type HairGridSize } from "@/lib/hairGridSettings";
import { sb } from "@/lib/supabase";
import { updateSiteSettings } from "@/lib/updateSiteSettings";
import { useLang } from "./Lang";

const counts = { "2x3": 6, "3x3": 9, "3x4": 12, "4x5": 19 } as const;

export function HairGridAdmin({ initial, onSaved }: { initial: unknown; onSaved?: (grid: unknown) => void }) {
  const el = useLang() === "el";
  const [observed, setObserved] = useState(initial);
  const [draft, setDraft] = useState(() => normalizeHairGridSettings(initial));
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error" | "conflict">("idle");
  const invalid = parseHairGridSettings(observed) === null;
  const dirty = invalid || !sameHairGridSettings(normalizeHairGridSettings(observed), draft);
  const saving = status === "saving";
  async function save() {
    const client = sb();
    if (!client || saving || !dirty) return;
    setStatus("saving");
    try {
      const next = await updateSiteSettings(client, latest => mergeHairGridSettings(latest, observed, draft));
      setObserved(next.hair_grid);
      onSaved?.(next.hair_grid);
      setDraft(normalizeHairGridSettings(next.hair_grid));
      setStatus("saved");
    } catch (error) {
      setStatus(error instanceof HairGridSettingsConflict ? "conflict" : "error");
    }
  }

  return <section className="grid gap-3 rounded-xl border border-line p-4 text-sm" aria-labelledby="hair-grid-title">
    <h3 id="hair-grid-title" className="font-medium">{el ? "Πλέγμα κουρεμάτων" : "Haircut grid"}</h3>
    <p id="hair-grid-note" className="text-muted">{el ? "Με ένα μέγεθος το πλέγμα είναι σταθερό. Με περισσότερα, επιλέγει ο επισκέπτης." : "One size fixes the layout. With more than one, visitors choose."}</p>
    <fieldset disabled={saving} aria-describedby="hair-grid-note" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <legend className="sr-only">{el ? "Διαθέσιμα μεγέθη" : "Available sizes"}</legend>
      {HAIR_GRID_SIZES.map(size => {
        const on = draft.sizes.includes(size);
        return <label key={size} className={`flex min-h-14 items-center justify-center gap-2 rounded-xl border px-1 py-2 ${on ? "border-accent bg-soft" : "border-line"}`}>
          <input type="checkbox" className="accent-accent" checked={on} disabled={on && draft.sizes.length === 1}
            onChange={() => { setDraft(current => toggleHairGridSize(current, size)); setStatus("idle"); }} />
          <span>{size.replace("x", " × ")}<span className="block text-xs text-muted">{counts[size]} {el ? "κουρέματα" : "cuts"}</span></span>
        </label>;
      })}
    </fieldset>
    {draft.sizes.length > 1 && <label className="grid gap-1">
      {el ? "Προεπιλογή" : "Default size"}
      <select className="input" value={draft.defaultSize} disabled={saving} onChange={(e) => {
        const size = e.target.value as HairGridSize;
        if (draft.sizes.includes(size)) { setDraft({ ...draft, defaultSize: size }); setStatus("idle"); }
      }}>{draft.sizes.map(size => <option value={size} key={size}>{size.replace("x", " × ")}</option>)}</select>
    </label>}
    <button type="button" className="btn-ghost min-h-11 justify-self-start" disabled={saving || !dirty} onClick={() => void save()}>
      {saving ? (el ? "Αποθήκευση…" : "Saving…") : (el ? "Αποθήκευση πλέγματος" : "Save grid")}
    </button>
    {status === "saved" && <span role="status">{el ? "Το πλέγμα αποθηκεύτηκε." : "Grid saved."}</span>}
    {status === "conflict" && <span role="alert">{el ? "Το πλέγμα άλλαξε από αλλού. Άνοιξε ξανά την καρτέλα πριν αποθηκεύσεις." : "Another admin changed the grid. Reopen this tab before saving."}</span>}
    {status === "error" && <span role="alert">{el ? "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." : "Couldn’t save. Try again."}</span>}
    {invalid && status === "idle" && <span role="alert">{el ? "Αποθήκευσε τα μεγέθη για να διορθώσεις τη ρύθμιση." : "Save the sizes to repair the current setting."}</span>}
  </section>;
}
