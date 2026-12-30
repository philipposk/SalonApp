"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { sb } from "@/lib/supabase";
import { haircutColours, resolveHaircutColour } from "@/lib/tryon";
import { defaultLooks, gridLook, layout, tileRect, type GridLook } from "@/lib/hairGrid";
import { defaultHairCatalog, isGridLook, normalizeHairDescription, parsePublicHairCatalog, type HairCatalogItem, type HairLookRequest } from "@/lib/hairCustomCatalog";
import { parseHairGridSettings, type HairGridSettings, type HairGridSize } from "@/lib/hairGridSettings";
import { neutralIdeas, suggestOnDevice, type ShadeIdeas } from "@/lib/hairShadePalette";
import { HairSamplePicker } from "./HairSamplePicker";
import { HairShadeCopy, LocalHairBoardPalette, useLocalHairBoardColour } from "./LocalHairBoardColour";
import { loadImage } from "./PhotoPicker";
import { CameraIcon, CloseIcon } from "./Icons";
import { useLang, useTryOnT } from "./Lang";
import { nameOf } from "@/lib/tryonText";
import { inApp } from "@/lib/app";

// Operator verifies the actual companion studio before setting both public values.
function studioHome(raw:string|undefined){
 if(process.env.NEXT_PUBLIC_HAIR_STUDIO_LINK_VERIFIED!=="1" || !raw)return null;
 try{const u=new URL(raw);return u.protocol==="https:" && !u.username && !u.password && !u.search && !u.hash && u.pathname==="/" && u.hostname.includes(".") && !/^[0-9.]+$/.test(u.hostname) ? u.origin+"/":null;}catch{return null;}
}
const studioUrl=studioHome(process.env.NEXT_PUBLIC_HAIR_STUDIO_URL);
const endpoint = "/api/try-on?view=grid";
async function hairHeaders() {
  const headers: Record<string,string> = {};
  const session = await sb()?.auth.getSession();
  const token=session?.data.session?.access_token;
  if (token) headers.Authorization="Bearer "+token;
  return headers;
}
type Info = {enabled:boolean;left:number;policy?:string;settings?:HairGridSettings;catalog?:unknown;catalogConfigured?:boolean;visitorCustom?:boolean};
type LookChoice = {id:string;description?:string;replacedId?:string};
type Board = { image:string; size:HairGridSize; looks:(LookChoice & {name:string})[]; colour:string; key:string; ideas?:ShadeIdeas };
const choiceDefaults=(size:HairGridSize,catalog:HairCatalogItem[],configured:boolean):LookChoice[] =>
  (configured?catalog.map(i=>i.id).slice(0,layout(size).lookCount):defaultLooks(size)).map(id=>({id}));
const backgroundCatalog=defaultHairCatalog();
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
function consentFor(policy: unknown, el:boolean, hasCustom=false) {
  if (policy !== "openai-standard-grid-v1" && policy !== "openai-zdr-grid-v1") return null;
  const retention = policy === "openai-standard-grid-v1";
  return el ? (hasCustom?"Συμφωνώ να σταλούν η φωτογραφία μου και οι περιγραφές κουρεμάτων μου στην OpenAI για μία εικόνα.":"Συμφωνώ να σταλεί η φωτογραφία μου στην OpenAI για μία εικόνα με τα κουρέματα.")+
    (retention ? " Η OpenAI ενδέχεται να κρατήσει δεδομένα έως 30 ημέρες για έλεγχο κατάχρησης, με εξαιρέσεις." : "") :
    (hasCustom?"I agree to send my photo and hairstyle descriptions to OpenAI to create one image.":"I agree to send my photo to OpenAI to create one sheet of hairstyles.")+
    (retention ? " OpenAI may keep data for up to 30 days for abuse monitoring, with exceptions." : "");
}

// Paint a presentation copy only. Neither zoom, download nor the authentic reference incurs inference.
async function compositeSheet(img:HTMLImageElement,original:string,size:HairGridSize,selected:number) {
  const g=layout(size); if(!g.originalOffset && selected===g.count)return img.src;
  const canvas=document.createElement("canvas");canvas.width=g.width;canvas.height=g.height;
  const ctx=canvas.getContext("2d");if(!ctx)throw new Error();
  ctx.drawImage(img,0,0);
  const bounds=(i:number)=>{const x=i%g.cols,y=Math.floor(i/g.cols),left=Math.round(x*g.width/g.cols),top=Math.round(y*g.height/g.rows);
    return {x:left,y:top,w:Math.round((x+1)*g.width/g.cols)-left,h:Math.round((y+1)*g.height/g.rows)-top};};
  ctx.fillStyle="#f1eeeb";
  if(g.originalOffset){
    const source=new Image();source.src=original;await source.decode();
    const cell=bounds(0);ctx.fillRect(cell.x,cell.y,cell.w,cell.h);
    const k=Math.min(cell.w/source.naturalWidth,cell.h/source.naturalHeight),w=source.naturalWidth*k,h=source.naturalHeight*k;
    ctx.drawImage(source,(cell.w-w)/2,(cell.h-h)/2,w,h);
  }
  for(let i=selected+g.originalOffset;i<g.count;i++){const r=bounds(i);ctx.fillRect(r.x,r.y,r.w,r.h);}
  return canvas.toDataURL("image/png");
}

export function HairTryOn({hairServices,visible,initialSettings}:{hairServices:string[];visible:boolean;initialSettings:HairGridSettings}) {
  const lang=useLang(), el=lang==="el", t=useTryOnT(), c=strings[lang];
  const [settings,setSettings]=useState(initialSettings), [size,setSize]=useState(initialSettings.defaultSize);
  const activeSize=useRef(size), activeCatalog=useRef<string|null>(null);
  const [catalog,setCatalog]=useState(backgroundCatalog), [configured,setConfigured]=useState(false);
  const [looks,setLooks]=useState<LookChoice[]>(()=>choiceDefaults(initialSettings.defaultSize,backgroundCatalog,false));
  const [info,setInfo]=useState<Info|null>(null), [revision,refresh]=useState(0);
  const [photo,setPhoto]=useState(""), [colour,setColour]=useState("suggest"), [custom,setCustom]=useState("#C0C0C0");
  const [ideas,setIdeas]=useState<ShadeIdeas|null>(null);
  const localPhoto=useRef<HTMLCanvasElement|null>(null);
  const autoColour=colour==="suggest";
  useEffect(()=>{
    if(!visible || !autoColour || !photo || !localPhoto.current || ideas)return;
    let cancelled=false;
    suggestOnDevice(localPhoto.current).then(value=>{if(!cancelled)setIdeas(value);}).catch(()=>{if(!cancelled)setIdeas(neutralIdeas());});
    return ()=>{cancelled=true;};
  },[visible,autoColour,photo,ideas]);
  const chosenColour=autoColour?ideas?.shades[0]:colour;
  const [consent,setConsent]=useState(false), [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [boards,setBoards]=useState<Board[]>([]), [detail,setDetail]=useState<Detail|null>(null);
  const input=useRef<HTMLInputElement>(null), dialog=useRef<HTMLDialogElement>(null), rendered=useRef<HTMLImageElement>(null);
  const inFlight=useRef(false),generation=useRef(0);
  const key=JSON.stringify([size,looks,colour]), board=boards.find(b=>b.key===key);
  const boardGeometry=useMemo(()=>{if(!board)return null;const grid=layout(board.size);
    return {cols:grid.cols,rows:grid.rows,start:grid.originalOffset,count:board.looks.length,padding:5};
  },[board]);
  const localBoard=useLocalHairBoardColour(board?.image??"",boardGeometry,visible);
  useEffect(()=>{localBoard.setShade("");},[board?.key,board?.image]);
  const currentBoardImage=localBoard.image??board?.image??"";

  const shade=resolveHaircutColour(chosenColour);
  const consentText=consentFor(info?.policy,el,looks.some(l=>l.description));
  const label=(id:string)=>{
    const item=catalog.find(i=>i.id===id);
    return isGridLook(id)?nameOf(t,"hair:"+id,gridLook(id).name):item&&"name" in item?item.name:id;
  };
  function chooseSize(s:HairGridSize){
    if(s===size || busy)return;
    activeSize.current=s;setSize(s);setLooks(choiceDefaults(s,catalog,configured));setConsent(false);setError("");
  }
  function chooseColour(v:string){setColour(v);setConsent(false);setError("");}
  const capacity=layout(size).lookCount, readyLooks=looks.length>0&&looks.length<=capacity;
  function toggleLook(id:string) {
    if(busy || size==="4x5" || !catalog.some(l=>l.id===id))return;
    setLooks(old=>old.some(l=>l.id===id)?old.filter(l=>l.id!==id):old.length<capacity?[...old,{id}]:old);
    setConsent(false);setError("");
  }
  function saveCustom(replace:string|null,description:string){
    if(busy || !accessible || info?.visitorCustom!==true || !normalizeHairDescription(description))return;
    const id=replace?.startsWith("visitor-")?replace:"visitor-"+crypto.randomUUID();
    setLooks(old=>replace&&old.some(l=>l.id===replace)?old.map(l=>l.id===replace?{id,description,replacedId:l.replacedId??(l.description?undefined:l.id)}:l):old.length<capacity?[...old,{id,description}]:old);
    setConsent(false);setError("");
  }
  function removeCustom(id:string){
    if(busy || !id.startsWith("visitor-"))return;
    setLooks(old=>old.flatMap(l=>l.id!==id?[l]:size==="4x5" && l.replacedId && catalog.some(i=>i.id===l.replacedId)?[{id:l.replacedId}]:[]));
    setConsent(false);setError("");
  }
  useEffect(()=>{
    if(!visible) return;
    // The app shows the samples only. Photos never leave the phone there, which is what its store privacy labels say.
    if(inApp()){setInfo({enabled:false,left:0});return;}
    const controller=new AbortController();
    hairHeaders().then(headers=>fetch(endpoint,{cache:"no-store",headers,signal:controller.signal})).then(async r=>{
      if(!r.ok) throw new Error();
      const value=await r.json() as Info;
      if(controller.signal.aborted) return;
      const policy=value.settings && parseHairGridSettings(value.settings);
      if(!value.enabled || !policy || !consentFor(value.policy,el) || !Number.isInteger(value.left) || value.left<0)
        {setInfo({enabled:false,left:0});setConsent(false);return;}
      const publicCatalog=parsePublicHairCatalog(value.catalog);
      if(!publicCatalog || typeof value.catalogConfigured!=="boolean"){
        setInfo({enabled:false,left:0});setConsent(false);return;
      }
      const signature=JSON.stringify([publicCatalog,value.catalogConfigured,value.visitorCustom===true]);
      const oldSize=activeSize.current;
      const nextSize=activeCatalog.current===null || !policy.sizes.includes(oldSize)?policy.defaultSize:oldSize;
      if(activeCatalog.current!==signature || nextSize!==oldSize)setLooks(choiceDefaults(nextSize,publicCatalog,value.catalogConfigured));
      activeCatalog.current=signature;activeSize.current=nextSize;
      setCatalog(publicCatalog);setConfigured(value.catalogConfigured);
      setSettings(policy);setSize(nextSize);setInfo(value);setConsent(false);
    }).catch(()=>{if(!controller.signal.aborted){setInfo({enabled:false,left:0});setConsent(false);}});
    return ()=>controller.abort();
  },[visible,revision,el]);
  useEffect(()=>{const d=dialog.current;if(detail && d && !d.open)d.showModal(); else if(!detail && d?.open)d.close();},[detail]);
  useEffect(()=>()=>{generation.current++;},[]);
  const accessible=info?.enabled && !!consentText;
  async function onFile(file:File){
    if(inFlight.current)return;
    const ticket=++generation.current;setConsent(false);setBoards([]);setError("");setPhoto("");setIdeas(null);localPhoto.current=null;
    try{const img=await loadImage(file,768);if(Math.min(img.width,img.height)<64)throw new Error();
      if(ticket===generation.current){localPhoto.current=img;setPhoto(img.toDataURL("image/jpeg",.88));}}
    catch{if(ticket===generation.current)setError(c.invalid);}
  }
  async function run(){
    if(!visible || !readyLooks || !photo || (autoColour&&!ideas) || !accessible || !consent || !info?.left || board || inFlight.current)return;
    inFlight.current=true;const ticket=generation.current;setBusy(true);setError("");setConsent(false);
    try{
      const payload=looks.map(({id,description}):HairLookRequest=>description?{id,description}:isGridLook(id)?id:{id});
      const ids=looks.map(l=>l.id);
      const response=await fetch(endpoint,{method:"POST",headers:{...await hairHeaders(),"content-type":"application/json"},
        body:JSON.stringify({kind:"hair-grid",size,looks:payload,image:photo,...(chosenColour?{colour:chosenColour}:{}),consent:true,policy:info.policy})});
      const result=await response.json();
      if(ticket!==generation.current)return;
      if(Number.isInteger(result.left) && result.left>=0) setInfo(v=>v?{...v,left:result.left}:null);
      if(!response.ok){
        if(result.error==="consent_required"||result.error==="grid_changed"||result.error==="catalog_changed"||result.error==="refresh"){setError(c.changed);refresh(n=>n+1);}
        else setError(result.error==="grid_mismatch"?c.mismatch:response.status===429?c.limit:c.failed);
        return;
      }
      if(result.size!==size || JSON.stringify(result.looks)!==JSON.stringify(ids) || typeof result.image!=="string" || !result.image.startsWith("data:image/jpeg;base64,"))throw new Error();
      const img=new Image();img.src=result.image;await img.decode();
      if(img.naturalWidth!==layout(size).width || img.naturalHeight!==layout(size).height) {setError(c.mismatch);return;}
      const image=await compositeSheet(img,photo,size,looks.length);
      if(ticket===generation.current)setBoards(prev=>[{image,size,looks:looks.map(l=>({...l,name:l.description??label(l.id)})),colour:chosenColour??"",key,...(autoColour&&ideas?{ideas}:{} )},...prev].slice(0,4));
    } catch {if(ticket===generation.current)setError(c.failed);}
    finally{inFlight.current=false;if(ticket===generation.current)setBusy(false);}
  }
  function zoom(i:number){
    const img=rendered.current;if(!board || !img?.complete || !img.naturalWidth)return;
    try{const r=tileRect(board.size,i+layout(board.size).originalOffset),can=document.createElement("canvas");can.width=r.w;can.height=r.h;
      const ctx=can.getContext("2d");if(!ctx)throw new Error();
      ctx.drawImage(img,r.x,r.y,r.w,r.h,0,0,r.w,r.h);
      setDetail({src:can.toDataURL("image/png"),name:board.looks[i].name,id:isGridLook(board.looks[i].id)?board.looks[i].id as GridLook:undefined,colour:localBoard.appliedShade||board.colour,index:i});
    }catch{setError(c.invalid);}
  }
  const updo=detail?.id==="ponytail"||detail?.id==="braided-bun"||detail?.id==="bridal-half-up";
  const service=updo && hairServices.includes("coiffure")?"coiffure":hairServices.includes("haircut")?"haircut":null;
  return <section aria-label={c.title} data-hair-grid className="mx-auto max-w-2xl space-y-4 pb-6">
    {visible && <HairSamplePicker el={el} looks={looks} catalog={catalog} max={capacity} fixed={size==="4x5"} label={label} onChoose={toggleLook}
      busy={busy} always={!!info && !accessible} customEnabled={!!accessible && !!info?.left && info.visitorCustom===true} onSaveCustom={saveCustom} onRemoveCustom={removeCustom}/>}
    {board && <><LocalHairBoardPalette el={el} state={localBoard} extra={board.ideas?.shades.slice(1).map(id=>resolveHaircutColour(id)?.hex??"").filter(Boolean)}/><div data-generated-board className="relative mx-auto max-w-md overflow-hidden rounded-2xl bg-soft">
      <img ref={rendered} src={currentBoardImage} width={layout(size).width} height={layout(size).height} alt={c.title} className="block h-auto w-full"/>
      <div className="absolute inset-0 grid" style={{gridTemplateColumns:`repeat(${layout(size).cols},1fr)`,gridTemplateRows:`repeat(${layout(size).rows},1fr)`}}>
        {!!layout(size).originalOffset && <span role="img" aria-label={el?"Πριν":"Original"} className="relative"><span className="absolute bottom-1 left-1 rounded bg-black/65 px-1 text-[10px] text-white">{el?"Πριν":"Original"}</span></span>}
        {board.looks.map((look,i)=><button type="button" aria-haspopup="dialog" key={look.id} onClick={()=>zoom(i)} aria-label={`${c.pick}: ${look.name}`}
          className="rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent"/>)}
      </div>
    </div></>}
    {!info && <p role="status" className="text-center text-sm text-muted">{c.checking}</p>}
    {info && !accessible && !inApp() && <p role="status" className="text-center text-sm text-muted">{c.off}</p>}
    {accessible && !board && <div className="mx-auto flex min-h-32 max-w-sm items-center justify-center gap-3 rounded-2xl bg-soft p-3">
      {photo && <img alt={t.yourPhoto} src={photo} className="h-28 w-24 rounded-lg object-contain"/>}
      <button type="button" data-studio-add-photo={photo?undefined:""} className="btn-ghost inline-flex min-h-11 items-center gap-2" onClick={()=>input.current?.click()} disabled={busy || !info?.left}>
        <CameraIcon size={20}/>{photo?c.newPhoto:c.photo}</button>
    </div>}
    <input ref={input} type="file" accept="image/*" aria-label={c.photo} hidden disabled={!accessible || busy}
      onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void onFile(f);}} />
    {board && <div className="flex justify-center gap-2"><button type="button" className="btn-ghost" onClick={()=>input.current?.click()} disabled={!accessible||busy}>{c.newPhoto}</button>
      <a className="btn-ghost" href={currentBoardImage} download={currentBoardImage.startsWith("blob:")||currentBoardImage.startsWith("data:image/png")?"emily-hair-looks.png":"emily-hair-looks.jpg"}>{c.save}</a></div>}
    {board?.ideas && <div data-shade-ideas className="mx-auto max-w-sm text-center">
      {studioUrl && <a className="btn-ghost" href={studioUrl} rel="noreferrer" referrerPolicy="no-referrer">{el?"Άνοιξε το Studio":"Open the studio"}</a>}
    </div>}
    {(!info || accessible) && settings.sizes.length>1 && <fieldset disabled={busy} className="text-center"><legend className="sr-only">{c.size}</legend>
      <div className="inline-flex gap-1 rounded-full border border-line bg-surface p-1">{settings.sizes.map(s=>
        <button type="button" key={s} aria-pressed={s===size} className={s===size?"btn-primary !py-2":"btn-ghost !py-2"} onClick={()=>chooseSize(s)}>{s.replace("x"," × ")}</button>)}</div>
    </fieldset>}
    {(!info || accessible) && !board && <fieldset disabled={busy} className="min-w-0 text-center"><legend className="sr-only">{c.colour}</legend>
      <div className="flex flex-wrap justify-center gap-0.5">
        <button type="button" className={autoColour?"btn-primary !min-h-11 !px-3 !py-1 text-xs":"btn-ghost !min-h-11 !px-3 !py-1 text-xs"} data-suggest-shade
          aria-pressed={autoColour} onClick={()=>chooseColour("suggest")}>{el?"Πρότεινέ μου":"Suggest for me"}</button>
        {[{id:"",hex:"",name:c.original,nameEl:c.original},...haircutColours].map(o=><button type="button" key={o.id} aria-label={o.hex?(el?`Χρώμα ${o.hex.toUpperCase()}`:`Colour ${o.hex.toUpperCase()}`):c.original}
          aria-pressed={colour===o.id} className="grid size-11 place-items-center rounded-full" onClick={()=>chooseColour(o.id)}>
          <span aria-hidden className={`size-7 rounded-full border border-line ${colour===o.id?"ring-2 ring-accent ring-offset-2 ring-offset-bg":""}`}
            style={{background:o.hex||"linear-gradient(135deg,#eee 48%,#8d8186 49%,#8d8186 52%,#eee 53%)"}}/></button>)}
        <label title={c.custom} className={`relative grid size-11 place-items-center rounded-full focus-within:ring-2 ${colour.startsWith("#")?"ring-2 ring-accent":""}`}>
          <span aria-hidden className="size-7 rounded-full border border-line" style={{background:colour.startsWith("#")?custom:"conic-gradient(#db8585,#ecdc9d,#a7d6b3,#99bedc,#c5a1d0,#db8585)"}}/>
          <input type="color" aria-label={c.custom} value={custom} className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            onClick={()=>chooseColour(custom)} onChange={e=>{const v=resolveHaircutColour(e.currentTarget.value);if(v){setCustom(v.hex);chooseColour(v.hex);}}}/>
        </label>
      </div>
      {shade && <HairShadeCopy el={el} hex={shade.hex}/>}
      {autoColour && photo && !ideas && <span className="sr-only" role="status">{el?"Επιλογή απόχρωσης…":"Finding a shade…"}</span>}
    </fieldset>}
    {accessible && photo && !board && !!info?.left && <label className="mx-auto flex max-w-lg items-start gap-2 text-xs text-muted">
      <input type="checkbox" className="mt-1 accent-accent" disabled={busy} checked={consent} onChange={e=>setConsent(e.currentTarget.checked)}/>
      <span>{consentText} <Link href="/privacy" className="underline">{c.privacy}</Link></span></label>}
    {accessible && !board && (info?.left || busy ? <div className="text-center"><button type="button" className="btn-primary disabled:opacity-50" onClick={()=>void run()} disabled={!photo||!consent||!readyLooks||busy||(autoColour&&!ideas)}>{busy?c.making:c.generate}</button></div>
      : <div className="text-center text-sm"><p role="status">{c.limit}</p><button type="button" className="btn-ghost" onClick={()=>refresh(n=>n+1)}>{c.tryAgain}</button></div>)}
    {error && <p role="alert" className="text-center text-sm text-accent">{error}</p>}
    <dialog ref={dialog} onClose={()=>setDetail(null)} onKeyDown={e=>{if(e.key==="Escape")e.stopPropagation();}}
      aria-label={detail?.name??c.title} className="m-auto max-h-[92dvh] w-[min(94vw,33rem)] rounded-2xl bg-bg p-3 text-ink backdrop:bg-black/65">
      {detail && <><div className="flex items-center justify-between gap-2 pb-2"><span className="min-w-0 break-words font-medium">{detail.name}</span>
        <button type="button" autoFocus aria-label={c.close} className="grid size-11 place-items-center rounded-full" onClick={()=>setDetail(null)}><CloseIcon size={20}/></button></div>
        <img src={detail.src} alt={detail.name} className="mx-auto block max-h-[65dvh] max-w-full rounded-xl object-contain"/>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <a className="btn-ghost" download={`emily-${detail.id??"look"}.png`} href={detail.src}>{c.save}</a>
          {detail.id && service && <Link className="btn-primary" href={"/book?"+new URLSearchParams({service,hairLook:detail.id+(detail.colour?"."+detail.colour:"")})}>{c.book}</Link>}
        </div></>}
    </dialog>
  </section>;
}
