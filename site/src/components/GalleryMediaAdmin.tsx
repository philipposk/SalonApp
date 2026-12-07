"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { galleryUploadFormat, homeMediaEligible, initialGalleryMedia, MAX_GALLERY_MEDIA, prependGalleryBatch, readGalleryMedia, SERVICE_GROUPS, uploadGalleryOriginal,
  type GalleryMediaCatalog, type GalleryMediaEntry, type GalleryServiceGroup, type PublicGalleryTechnician } from "@/lib/galleryMedia";
import { sb } from "@/lib/supabase";
import { SettingsConflict, updateSiteSettings } from "@/lib/updateSiteSettings";
import { useLang } from "./Lang";

const copy = {
  en: { heading:"Salon photos and videos", description:"Only upload work approved for public use. Original files are stored as-is. New additions appear first in their group; removing an item unlinks it without deleting the original.",
    group:"Service group for new uploads", add:"Add photos or videos", uploading:"Uploading original files…", video:"Video", image:"Photo", imageAlt:"Gallery preview", up:"Move up", down:"Move down",
    remove:"Remove item", name:"Public title (optional)", home:"Homepage", about:"About", service:"Service gallery", person:"Technician credit", unassigned:"Salon work (no individual credit)", poster:"Choose video cover",
    publish:"Publish media", saved:"Media published.", loading:"Loading media…", retry:"Reload", noItems:"No managed photos or videos yet.", conflict:"Another admin changed the media. Reload before publishing.",
    uploadError:"One or more originals could not be uploaded. Supported: JPG, PNG, GIF, WebP, AVIF, MP4, WebM, MOV, subject to storage limits.", error:"Couldn’t save the media.", max:"Too many items. The gallery holds up to 120 managed items.",
    groups:{nails:"Nails",hair:"Hair",brows:"Brows",lashes:"Lashes",team:"Team",other:"Other"} },
  el: { heading:"Φωτογραφίες και βίντεο του σαλονιού", description:"Ανέβασε μόνο έργα για δημόσια προβολή. Τα πρωτότυπα αρχεία μένουν αναλλοίωτα. Οι νέες προσθήκες εμφανίζονται πρώτες στην κατηγορία τους· η αφαίρεση δεν διαγράφει το πρωτότυπο.",
    group:"Κατηγορία νέων αρχείων", add:"Πρόσθεσε φωτογραφίες ή βίντεο", uploading:"Ανέβασμα πρωτότυπων αρχείων…", video:"Βίντεο", image:"Φωτογραφία", imageAlt:"Προεπισκόπηση συλλογής", up:"Μετακίνηση πάνω", down:"Μετακίνηση κάτω",
    remove:"Αφαίρεση", name:"Δημόσιος τίτλος (προαιρετικός)", home:"Αρχική", about:"Σχετικά", service:"Συλλογή υπηρεσίας", person:"Απόδοση σε τεχνίτρια", unassigned:"Έργο σαλονιού (χωρίς όνομα)", poster:"Διάλεξε εξώφυλλο βίντεο",
    publish:"Δημοσίευση", saved:"Η συλλογή δημοσιεύτηκε.", loading:"Φόρτωση συλλογής…", retry:"Επαναφόρτωση", noItems:"Δεν υπάρχουν ακόμη αρχεία στη συλλογή.", conflict:"Άλλος διαχειριστής άλλαξε τη συλλογή. Φόρτωσέ την ξανά.",
    uploadError:"Κάποια αρχεία δεν ανέβηκαν. Επιτρέπονται JPG, PNG, GIF, WebP, AVIF, MP4, WebM, MOV, ανάλογα με τα όρια αποθήκευσης.", error:"Δεν έγινε η δημοσίευση.", max:"Έως 120 αρχεία στη συλλογή.",
    groups:{nails:"Νύχια",hair:"Μαλλιά",brows:"Φρύδια",lashes:"Βλεφαρίδες",team:"Ομάδα",other:"Άλλο"} },
};
const empty: GalleryMediaCatalog = { revision:0, homePlacementVersion:1, items:[] };
const IMAGE_ACCEPT = ".jpg,.jpeg,.png,.gif,.webp,.avif";

export function GalleryMediaAdmin({ uid }: { uid: string }) {
  const t = copy[useLang()];
  const router = useRouter();
  const [book,setBook] = useState<GalleryMediaCatalog|null>(null);
  const [draft,setDraft] = useState<GalleryMediaEntry[]>([]);
  const [unpublishedSeed,setUnpublishedSeed] = useState(false);
  const [team,setTeam] = useState<PublicGalleryTechnician[]>([]);
  const [group,setGroup] = useState<GalleryServiceGroup>("nails");
  const [status,setStatus] = useState<"loading"|"ready"|"uploading"|"saving"|"saved"|"error"|"conflict"|"max"|"uploadError">("loading");
  const mutex = useRef(false);
  const blocked = status === "loading" || status === "saving" || status === "uploading";
  const dirty = unpublishedSeed || JSON.stringify(draft) !== JSON.stringify(book?.items);

  const load = useCallback(async () => {
    const client = sb();
    setStatus("loading");
    if (!client) { setStatus("error"); return; }
    try {
      const [settings,people] = await Promise.all([
        client.from("site_settings").select("data").eq("id",1).single(),
        client.from("site_staff_public").select("id,name,slug").order("sort"),
      ]);
      if (settings.error || people.error || !settings.data) throw new Error();
      const saved = readGalleryMedia(settings.data.data);
      const catalog = saved ?? initialGalleryMedia() ?? empty;
      setUnpublishedSeed(!saved && catalog.items.length > 0);
      setBook(catalog); setDraft(catalog.items); setTeam((people.data ?? []) as PublicGalleryTechnician[]); setStatus("ready");
    } catch { setStatus("error"); }
  },[]);
  useEffect(() => { void load(); },[load]);

  function update(id: string, patch: Partial<GalleryMediaEntry>) {
    setDraft((items) => items.map((item) => item.id === id ? { ...item,...patch } : item));
    if (status !== "conflict") setStatus("ready");
  }
  function move(at: number,offset: number) {
    setDraft((items) => {const next = [...items], to = at+offset; if (to < 0 || to >= next.length) return items;
      [next[to],next[at]] = [next[at],next[to]]; return next;});
    if (status !== "conflict") setStatus("ready");
  }
  async function pick(event: ChangeEvent<HTMLInputElement>, coverId?: string) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length || mutex.current || blocked || status === "conflict") return;
    if (!coverId && files.length + draft.length > MAX_GALLERY_MEDIA) {setStatus("max");return;}
    const client = sb();
    if (!client) {setStatus("error");return;}
    mutex.current = true; setStatus("uploading");
    const added: GalleryMediaEntry[] = [];
    let failed = false;
    try {
      for (const file of files) {
        const format = galleryUploadFormat(file);
        if (!format || (coverId && format.kind !== "image")) { failed = true; continue; }
        const id = crypto.randomUUID();
        // Upload the exact File directly to the existing Supabase bucket, not
        // through a Vercel function/thumbnail transform/size-limited JSON body.
        const bucket = client.storage.from("salon-media");
        try {
          const {src} = await uploadGalleryOriginal(bucket,uid,id,file);
          if (coverId) setDraft((items) => items.map((item) => item.id === coverId ? {...item,poster:src}:item));
          else added.push({id,src,kind:format.kind,title:"",serviceGroup:group,technicianId:null,
            showHome:homeMediaEligible(group, format.kind),showAbout:true,showService:group !== "other"});
        } catch { failed = true; }
      }
    } catch {failed = true;}
    finally {
      if (added.length) setDraft((items) => prependGalleryBatch(items,added));
      mutex.current = false; setStatus(failed ? "uploadError" : "ready");
    }
  }
  async function publish() {
    const client = sb();
    if (!client || !book || !dirty || mutex.current || status === "conflict") return;
    const catalog = readGalleryMedia({gallery_media:{revision:book.revision+1,homePlacementVersion:1,teamCategoryVersion:1,items:draft}});
    // Never silently drop a draft row through normalization.
    if (!catalog || catalog.items.length !== draft.length) { setStatus("error"); return; }
    mutex.current = true; setStatus("saving");
    try {
      await updateSiteSettings(client,(current) => {
        if ((readGalleryMedia(current)?.revision ?? 0) !== book.revision) throw new SettingsConflict();
        return {...current,gallery_media:catalog};
      });
      setBook(catalog);setDraft(catalog.items);setUnpublishedSeed(false);setStatus("saved");router.refresh();
    } catch (error) {setStatus(error instanceof SettingsConflict ? "conflict" : "error");}
    finally {mutex.current = false;}
  }
  return <section className="card grid gap-3 p-4 sm:p-5" aria-label={t.heading}>
    <h2 className="font-display text-xl">{t.heading}</h2><p className="text-sm text-muted">{t.description}</p>
    {!book ? <p role="status">{status === "loading" ? t.loading : t.error}</p> : <>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">{t.group}<select className="input" value={group} disabled={blocked}
          onChange={(event) => { const selected = SERVICE_GROUPS.find((value) => value === event.target.value); if (selected) setGroup(selected); }}>
          {SERVICE_GROUPS.map((value) => <option key={value} value={value}>{t.groups[value]}</option>)}
        </select></label>
        <label className="btn-ghost min-h-11 cursor-pointer focus-within:ring-2 focus-within:ring-accent">{t.add}
          <input type="file" multiple disabled={blocked || status === "conflict"} className="sr-only" accept={`${IMAGE_ACCEPT},.mp4,.webm,.mov`} onChange={(event) => void pick(event)} />
        </label>
      </div>
      {!draft.length && <p className="text-muted">{t.noItems}</p>}
      <ol className="grid gap-3">
        {draft.map((item,index) => <li key={item.id} className="grid min-w-0 gap-3 rounded-xl border border-line p-3 sm:grid-cols-[6rem_1fr]">
          <div className="grid content-start gap-1 text-xs text-muted">
            {item.kind === "image" || item.poster ? <img src={item.kind === "image" ? item.src : item.poster} alt={t.imageAlt} className="aspect-square w-full max-w-24 rounded-md object-cover" loading="lazy" />
              : <video src={item.src} controls preload="none" playsInline className="aspect-square w-full max-w-24 rounded-md bg-soft object-cover" />}
            {index+1}. {item.kind === "video" ? t.video : t.image}
          </div>
          <fieldset disabled={blocked} className="grid min-w-0 gap-2">
            <label className="grid gap-1 text-sm">{t.name}<input className="input" maxLength={90} value={item.title} onChange={(event) => update(item.id,{title:event.target.value})} /></label>
            <div className="flex flex-wrap gap-2">
              <label className="grid flex-1 gap-1 text-sm">{t.group}<select className="input" value={item.serviceGroup}
                onChange={(event) => {const value=SERVICE_GROUPS.find((candidate) => candidate===event.target.value);if(value)update(item.id,{serviceGroup:value,showHome:item.showHome&&homeMediaEligible(value, item.kind)});}}>
                {SERVICE_GROUPS.map((value) => <option key={value} value={value}>{t.groups[value]}</option>)}
              </select></label>
              <label className="grid min-w-0 flex-1 gap-1 text-sm">{t.person}<select className="input" value={item.technicianId ?? ""}
                onChange={(event) => update(item.id,{technicianId:event.target.value || null})}>
                <option value="">{t.unassigned}</option>{team.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
              </select></label>
            </div>
            <div className="flex flex-wrap gap-3 text-sm">
              <label><input type="checkbox" disabled={!homeMediaEligible(item.serviceGroup, item.kind)} checked={item.showHome} onChange={(event) => update(item.id,{showHome:event.target.checked})} /> {t.home}</label>
              <label><input type="checkbox" checked={item.showAbout} onChange={(event) => update(item.id,{showAbout:event.target.checked})} /> {t.about}</label>
              <label><input type="checkbox" checked={item.showService} onChange={(event) => update(item.id,{showService:event.target.checked})} /> {t.service}</label>
            </div>
            <div className="flex flex-wrap gap-2">
              {item.kind === "video" && <label className="btn-ghost min-h-11 cursor-pointer focus-within:ring-2 focus-within:ring-accent">{t.poster}<input type="file" accept={IMAGE_ACCEPT} className="sr-only" onChange={(event) => void pick(event,item.id)} /></label>}
              <button type="button" className="btn-ghost min-h-11" disabled={index===0} onClick={() => move(index,-1)} aria-label={t.up}>↑</button>
              <button type="button" className="btn-ghost min-h-11" disabled={index===draft.length-1} onClick={() => move(index,1)} aria-label={t.down}>↓</button>
              <button type="button" className="btn-ghost min-h-11" onClick={() => {setDraft((items) => items.filter((x) => x.id !== item.id));if (status !== "conflict") setStatus("ready");}}>{t.remove}</button>
            </div>
          </fieldset>
        </li>)}
      </ol>
      <button type="button" className="btn-primary min-h-11 justify-self-start" disabled={!dirty || blocked || status === "conflict"} onClick={() => void publish()}>{t.publish}</button>
    </>}
    {(status === "error" || status === "conflict") && <div role="alert" className="text-sm text-accent">{status === "conflict" ? t.conflict : t.error} <button type="button" className="underline" onClick={() => void load()}>{t.retry}</button></div>}
    {status === "max" && <p role="alert">{t.max}</p>}{status === "uploadError" && <p role="alert">{t.uploadError}</p>}
    {status === "uploading" && <p role="status">{t.uploading}</p>}{status === "saved" && <p role="status">{t.saved}</p>}
  </section>;
}
