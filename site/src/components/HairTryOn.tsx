"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { sb } from "@/lib/supabase";
import { haircutColours, resolveHaircutColour } from "@/lib/tryon";
import { defaultLooks, validLooks, gridLook, layout, tileRect, type GridLook } from "@/lib/hairGrid";
import { parseHairGridSettings, type HairGridSettings, type HairGridSize } from "@/lib/hairGridSettings";
import { HairSamplePicker } from "./HairSamplePicker";
import { HairArchiveControls, type ArchiveReceipt } from "./HairArchiveControls";
import { loadImage } from "./PhotoPicker";
import { CameraIcon, CloseIcon } from "./Icons";
import { useLang, useTryOnT } from "./Lang";
import { nameOf } from "@/lib/tryonText";

const endpoint = "/api/try-on?view=grid";
async function hairHeaders() {
  const headers: Record<string,string> = {};
  const session = await sb()?.auth.getSession();
  const token=session?.data.session?.access_token;
  if (token) headers.Authorization="Bearer "+token;
  return headers;
}
const ARCHIVE_POLICY="salon-grid-archive-v1";
type Info = {enabled:boolean;left:number;policy?:string;archivePolicy?:string;settings?:HairGridSettings};
type Board = { image:string; size:HairGridSize; looks:GridLook[]; colour:string; key:string };
type Detail = {src:string;name:string;id?:GridLook;colour:string;index?:number};
const strings = {
  en:{title:"Hair looks",
    checking:"Checking availability…", off:"Personal previews are unavailable right now.", limit:"You’ve used today’s free preview, or your network is at its limit.",
    photo:"Add photo",newPhoto:"Change photo",colour:"Colour",original:"My colour",custom:"Custom colour", size:"Grid size",looks:"Choose hairstyles",
    generate:"Create my looks",making:"Creating your looks…", close:"Close", save:"Save",book:"Book this look", pick:"Enlarge look", privacy:"Privacy",
    invalid:"That photo could not be opened.", failed:"Your preview couldn’t be made. No automatic retry was sent.",
    mismatch:"The image didn’t fit the grid, so we haven’t labelled any of the looks. No second request was sent.", changed:"Options changed. Review them before trying again.", tryAgain:"Check again"},
  el:{title:"Κουρέματα",
    checking:"Έλεγχος διαθεσιμότητας…", off:"Η προσωπική δοκιμή δεν είναι διαθέσιμη τώρα.",limit:"Η δωρεάν δοκιμή σου έγινε ή το δίκτυό σου έφτασε το όριο.",
    photo:"Προσθήκη φωτογραφίας",newPhoto:"Αλλαγή φωτογραφίας",colour:"Χρώμα",original:"Το χρώμα μου",custom:"Άλλη απόχρωση",size:"Μέγεθος πλέγματος",looks:"Επιλογή κουρεμάτων",
    generate:"Δημιουργία δοκιμής",making:"Ετοιμάζουμε τη δοκιμή…",close:"Κλείσιμο",save:"Αποθήκευση",book:"Ραντεβού με αυτό το στυλ",pick:"Μεγέθυνση",privacy:"Απόρρητο",
    invalid:"Η φωτογραφία δεν άνοιξε.",failed:"Η δοκιμή δεν ολοκληρώθηκε. Δεν έγινε αυτόματη επανάληψη.",
    mismatch:"Η εικόνα δεν ταίριαξε στο πλέγμα. Δεν δείχνουμε λάθος κουρέματα και δεν έγινε δεύτερη κλήση.",changed:"Οι επιλογές άλλαξαν. Έλεγξέ τες πριν δοκιμάσεις ξανά.",tryAgain:"Έλεγχος ξανά"}
};
function consentFor(policy: unknown, el:boolean) {
  if (policy !== "openai-standard-grid-v1" && policy !== "openai-zdr-grid-v1") return null;
  const retention = policy === "openai-standard-grid-v1";
  return el ? "Συμφωνώ να σταλεί η φωτογραφία μου στην OpenAI για μία εικόνα με τα κουρέματα."+
    (retention ? " Η OpenAI ενδέχεται να κρατήσει δεδομένα έως 30 ημέρες για έλεγχο κατάχρησης, με εξαιρέσεις." : "") :
    "I agree to send my photo to OpenAI to create one sheet of hairstyles."+
    (retention ? " OpenAI may keep data for up to 30 days for abuse monitoring, with exceptions." : "");
}

// Paint a presentation copy only. Neither zoom, download nor the authentic reference incurs inference.
async function compositeSheet(img:HTMLImageElement,original:string,size:HairGridSize,selected:number) {
  const g=layout(size); if(!g.originalOffset)return img.src;
  const canvas=document.createElement("canvas");canvas.width=g.width;canvas.height=g.height;
  const ctx=canvas.getContext("2d");if(!ctx)throw new Error();
  ctx.drawImage(img,0,0);
  const source=new Image();source.src=original;await source.decode();
  const bounds=(i:number)=>{const x=i%g.cols,y=Math.floor(i/g.cols),left=Math.round(x*g.width/g.cols),top=Math.round(y*g.height/g.rows);
    return {x:left,y:top,w:Math.round((x+1)*g.width/g.cols)-left,h:Math.round((y+1)*g.height/g.rows)-top};};
  const cell=bounds(0);ctx.fillStyle="#f1eeeb";ctx.fillRect(cell.x,cell.y,cell.w,cell.h);
  const k=Math.min(cell.w/source.naturalWidth,cell.h/source.naturalHeight),w=source.naturalWidth*k,h=source.naturalHeight*k;
  ctx.drawImage(source,(cell.w-w)/2,(cell.h-h)/2,w,h);
  for(let i=selected+g.originalOffset;i<g.count;i++){const r=bounds(i);ctx.fillRect(r.x,r.y,r.w,r.h);}
  return canvas.toDataURL("image/png");
}

export function HairTryOn({hairServices,visible,initialSettings}:{hairServices:string[];visible:boolean;initialSettings:HairGridSettings}) {
  const lang=useLang(), el=lang==="el", t=useTryOnT(), c=strings[lang];
  const [settings,setSettings]=useState(initialSettings), [size,setSize]=useState(initialSettings.defaultSize);
  const [looks,setLooks]=useState<GridLook[]>(()=>defaultLooks(initialSettings.defaultSize));
  const [info,setInfo]=useState<Info|null>(null), [revision,refresh]=useState(0);
  const [photo,setPhoto]=useState(""), [colour,setColour]=useState(""), [custom,setCustom]=useState("#C0C0C0");
  const [keepCopy,setKeepCopy]=useState(false), [receipt,setReceipt]=useState<ArchiveReceipt|null>(null), [archiveStatus,setArchiveStatus]=useState("");
  const [consent,setConsent]=useState(false), [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [boards,setBoards]=useState<Board[]>([]), [detail,setDetail]=useState<Detail|null>(null);
  const input=useRef<HTMLInputElement>(null), dialog=useRef<HTMLDialogElement>(null), rendered=useRef<HTMLImageElement>(null);
  const inFlight=useRef(false),generation=useRef(0);
  const key=JSON.stringify([size,looks,colour]), board=boards.find(b=>b.key===key);
  const shade=resolveHaircutColour(colour);
  const colourName=shade ? (el?shade.nameEl:shade.name):c.original;
  const consentText=consentFor(info?.policy,el);
  const label=(id:GridLook)=>nameOf(t,"hair:"+id,gridLook(id).name);
  function chooseSize(s:HairGridSize){ setSize(s);setLooks(defaultLooks(s));setConsent(false);setKeepCopy(false);setError(""); }
  function chooseColour(v:string){setColour(v);setConsent(false);setKeepCopy(false);setError("");}
  const readyLooks=validLooks(size,looks);
  function toggleLook(id:GridLook) {
    if(busy)return;
    setLooks(old=>old.includes(id)?old.filter(x=>x!==id):old.length<layout(size).lookCount?[...old,id]:old);
    setConsent(false);setKeepCopy(false);setError("");
  }
  useEffect(()=>{
    if(!visible) return;
    const controller=new AbortController();
    hairHeaders().then(headers=>fetch(endpoint,{cache:"no-store",headers,signal:controller.signal})).then(async r=>{
      if(!r.ok) throw new Error();
      const value=await r.json() as Info;
      if(controller.signal.aborted) return;
      const policy=value.settings && parseHairGridSettings(value.settings);
      if(!value.enabled || !policy || !consentFor(value.policy,el) || !Number.isInteger(value.left) || value.left<0)
        {setInfo({enabled:false,left:0});setConsent(false);return;}
      setSettings(policy);setSize(s=>{ if(policy.sizes.includes(s)) return s; return policy.defaultSize; });
      setInfo(value);setConsent(false);setKeepCopy(false);
    }).catch(()=>{if(!controller.signal.aborted){setInfo({enabled:false,left:0});setConsent(false);}});
    return ()=>controller.abort();
  },[visible,revision,el]);
  useEffect(()=>{setLooks(defaultLooks(size));},[size]);
  useEffect(()=>{const d=dialog.current;if(detail && d && !d.open)d.showModal(); else if(!detail && d?.open)d.close();},[detail]);
  useEffect(()=>()=>{generation.current++;},[]);
  const accessible=info?.enabled && !!consentText;
  async function onFile(file:File){
    if(inFlight.current)return;
    const ticket=++generation.current;setConsent(false);setKeepCopy(false);setArchiveStatus("");setBoards([]);setError("");setPhoto("");
    try{const img=await loadImage(file,768);if(Math.min(img.width,img.height)<64)throw new Error();
      if(ticket===generation.current)setPhoto(img.toDataURL("image/jpeg",.88));}
    catch{if(ticket===generation.current)setError(c.invalid);}
  }
  async function run(){
    if(!visible || !readyLooks || !photo || !accessible || !consent || !info?.left || board || inFlight.current)return;
    inFlight.current=true;const ticket=generation.current;setBusy(true);setError("");setArchiveStatus("");setConsent(false);
    const saving=keepCopy&&info.archivePolicy===ARCHIVE_POLICY;setKeepCopy(false);
    try{
      const response=await fetch(endpoint,{method:"POST",headers:{...await hairHeaders(),"content-type":"application/json"},
        body:JSON.stringify({kind:"hair-grid",size,looks,image:photo,...(colour?{colour}:{}),consent:true,policy:info.policy,...(saving?{archiveConsent:true,archivePolicy:ARCHIVE_POLICY}:{})})});
      const result=await response.json();
      if(ticket!==generation.current)return;
      if(Number.isInteger(result.left) && result.left>=0) setInfo(v=>v?{...v,left:result.left}:null);
      if(!response.ok){
        if(result.error==="consent_required"||result.error==="grid_changed"||result.error==="refresh"){setError(c.changed);refresh(n=>n+1);}
        else setError(result.error==="grid_mismatch"?c.mismatch:response.status===429?c.limit:c.failed);
        return;
      }
      if(saving){
        const a=result.archive;
        if(a?.ref&&a?.deletionToken)setReceipt({ref:a.ref,deletionToken:a.deletionToken,expiresAt:a.expiresAt});
        setArchiveStatus(a?.saved?(el?"Το Emily κράτησε αντίγραφο.":"Emily kept a copy."):(el?"Η αποθήκευση δεν επιβεβαιώθηκε.":"The salon copy wasn’t confirmed."));
      }
      if(result.size!==size || JSON.stringify(result.looks)!==JSON.stringify(looks) || typeof result.image!=="string" || !result.image.startsWith("data:image/jpeg;base64,"))throw new Error();
      const img=new Image();img.src=result.image;await img.decode();
      if(img.naturalWidth!==layout(size).width || img.naturalHeight!==layout(size).height) {setError(c.mismatch);return;}
      const image=await compositeSheet(img,photo,size,looks.length);
      if(ticket===generation.current)setBoards(prev=>[{image,size,looks:[...looks],colour,key},...prev].slice(0,4));
    } catch {if(ticket===generation.current)setError(c.failed);}
    finally{inFlight.current=false;if(ticket===generation.current)setBusy(false);}
  }
  function zoom(i:number){
    const img=rendered.current;if(!board || !img?.complete || !img.naturalWidth)return;
    try{const r=tileRect(board.size,i+layout(board.size).originalOffset),can=document.createElement("canvas");can.width=r.w;can.height=r.h;
      const ctx=can.getContext("2d");if(!ctx)throw new Error();
      ctx.drawImage(img,r.x,r.y,r.w,r.h,0,0,r.w,r.h);
      setDetail({src:can.toDataURL("image/png"),name:label(board.looks[i]),id:board.looks[i],colour:board.colour,index:i});
    }catch{setError(c.invalid);}
  }
  const updo=detail?.id==="ponytail"||detail?.id==="braided-bun"||detail?.id==="bridal-half-up";
  const service=updo && hairServices.includes("coiffure")?"coiffure":hairServices.includes("haircut")?"haircut":null;
  return <section aria-label={c.title} data-hair-grid className="mx-auto max-w-2xl space-y-4 pb-6">
    {visible && <HairSamplePicker el={el} looks={looks} max={layout(size).lookCount} label={label} onChoose={toggleLook} busy={busy}/>}
    {board && <div className="relative mx-auto max-w-md overflow-hidden rounded-2xl bg-soft">
      <img ref={rendered} src={board.image} width={layout(size).width} height={layout(size).height} alt={c.title} className="block h-auto w-full"/>
      <div className="absolute inset-0 grid" style={{gridTemplateColumns:`repeat(${layout(size).cols},1fr)`,gridTemplateRows:`repeat(${layout(size).rows},1fr)`}}>
        {!!layout(size).originalOffset && <span role="img" aria-label={el?"Πριν":"Original"} className="relative"><span className="absolute bottom-1 left-1 rounded bg-black/65 px-1 text-[10px] text-white">{el?"Πριν":"Original"}</span></span>}
        {board.looks.map((id,i)=><button type="button" aria-haspopup="dialog" key={id} onClick={()=>zoom(i)} aria-label={`${c.pick}: ${label(id)}`}
          className="rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent"/>)}
      </div>
    </div>}
    {!info && <p role="status" className="text-center text-sm text-muted">{c.checking}</p>}
    {info && !accessible && <p role="status" className="text-center text-sm text-muted">{c.off}</p>}
    {accessible && !board && <div className="mx-auto flex min-h-32 max-w-sm items-center justify-center gap-3 rounded-2xl bg-soft p-3">
      {photo && <img alt={t.yourPhoto} src={photo} className="h-28 w-24 rounded-lg object-contain"/>}
      <button type="button" className="btn-ghost inline-flex min-h-11 items-center gap-2" onClick={()=>input.current?.click()} disabled={busy || !info?.left}>
        <CameraIcon size={20}/>{photo?c.newPhoto:c.photo}</button>
    </div>}
    <input ref={input} type="file" accept="image/*" aria-label={c.photo} hidden disabled={!accessible || busy}
      onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void onFile(f);}} />
    {board && <div className="flex justify-center gap-2"><button type="button" className="btn-ghost" onClick={()=>input.current?.click()} disabled={!accessible||busy}>{c.newPhoto}</button>
      <a className="btn-ghost" href={board.image} download={board.image.startsWith("data:image/png")?"emily-hair-looks.png":"emily-hair-looks.jpg"}>{c.save}</a></div>}
    {settings.sizes.length>1 && <fieldset disabled={busy} className="text-center"><legend className="sr-only">{c.size}</legend>
      <div className="inline-flex gap-1 rounded-full border border-line bg-surface p-1">{settings.sizes.map(s=>
        <button type="button" key={s} aria-pressed={s===size} className={s===size?"btn-primary !py-2":"btn-ghost !py-2"} onClick={()=>chooseSize(s)}>{s.replace("x"," × ")}</button>)}</div>
    </fieldset>}
    <fieldset disabled={busy} className="min-w-0 text-center"><legend className="sr-only">{c.colour}</legend>
      <div className="flex flex-wrap justify-center gap-0.5">
        {[{id:"",hex:"",name:c.original,nameEl:c.original},...haircutColours].map(o=><button type="button" key={o.id} aria-label={el?o.nameEl:o.name}
          title={el?o.nameEl:o.name} aria-pressed={colour===o.id} className="grid size-11 place-items-center rounded-full" onClick={()=>chooseColour(o.id)}>
          <span aria-hidden className={`size-7 rounded-full border border-line ${colour===o.id?"ring-2 ring-accent ring-offset-2 ring-offset-bg":""}`}
            style={{background:o.hex||"linear-gradient(135deg,#eee 48%,#8d8186 49%,#8d8186 52%,#eee 53%)"}}/></button>)}
        <label title={c.custom} className={`relative grid size-11 place-items-center rounded-full focus-within:ring-2 ${colour.startsWith("#")?"ring-2 ring-accent":""}`}>
          <span aria-hidden className="size-7 rounded-full border border-line" style={{background:colour.startsWith("#")?custom:"conic-gradient(#db8585,#ecdc9d,#a7d6b3,#99bedc,#c5a1d0,#db8585)"}}/>
          <input type="color" aria-label={c.custom} value={custom} className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            onClick={()=>chooseColour(custom)} onChange={e=>{const v=resolveHaircutColour(e.currentTarget.value);if(v){setCustom(v.hex);chooseColour(v.hex);}}}/>
        </label>
      </div>
      <p className="text-xs text-muted">{colourName}</p>
    </fieldset>
    {accessible && photo && !board && !!info?.left && <label className="mx-auto flex max-w-lg items-start gap-2 text-xs text-muted">
      <input type="checkbox" className="mt-1 accent-accent" disabled={busy} checked={consent} onChange={e=>setConsent(e.currentTarget.checked)}/>
      <span>{consentText} <Link href="/privacy" className="underline">{c.privacy}</Link></span></label>}
    {accessible && photo && !board && !!info?.left && info?.archivePolicy===ARCHIVE_POLICY && <label className="mx-auto flex max-w-lg items-start gap-2 text-xs text-muted">
      <input type="checkbox" className="mt-1 accent-accent" disabled={busy} checked={keepCopy} onChange={e=>setKeepCopy(e.currentTarget.checked)}/>
      <span>{el?"18+ · Κράτησε τη δοκιμή μου στο Emily για 30 μέρες.":"18+ · Keep my result at Emily for 30 days."}</span>
    </label>}
    {archiveStatus&&<p role="status" className="text-center text-xs text-muted">{archiveStatus}</p>}
    <HairArchiveControls receipt={receipt}/>
    {accessible && !board && (info?.left || busy ? <div className="text-center"><button type="button" className="btn-primary disabled:opacity-50" onClick={()=>void run()} disabled={!photo||!consent||!readyLooks||busy}>{busy?c.making:c.generate}</button></div>
      : <div className="text-center text-sm"><p role="status">{c.limit}</p><button type="button" className="btn-ghost" onClick={()=>refresh(n=>n+1)}>{c.tryAgain}</button></div>)}
    {error && <p role="alert" className="text-center text-sm text-accent">{error}</p>}
    <dialog ref={dialog} onClose={()=>setDetail(null)} onKeyDown={e=>{if(e.key==="Escape")e.stopPropagation();}}
      aria-label={detail?.name??c.title} className="m-auto max-h-[92dvh] w-[min(94vw,33rem)] rounded-2xl bg-bg p-3 text-ink backdrop:bg-black/65">
      {detail && <><div className="flex items-center justify-between gap-2 pb-2"><span className="font-medium">{detail.name}</span>
        <button type="button" autoFocus aria-label={c.close} className="grid size-11 place-items-center rounded-full" onClick={()=>setDetail(null)}><CloseIcon size={20}/></button></div>
        <img src={detail.src} alt={detail.name} className="mx-auto block max-h-[65dvh] max-w-full rounded-xl object-contain"/>
        {detail.id && <div className="mt-3 flex flex-wrap justify-center gap-2">
          <a className="btn-ghost" download={`emily-${detail.id}.png`} href={detail.src}>{c.save}</a>
          {service && <Link className="btn-primary" href={"/book?"+new URLSearchParams({service,hairLook:detail.id+(detail.colour?"."+detail.colour:"")})}>{c.book}</Link>}
        </div>}</>}
    </dialog>
  </section>;
}
