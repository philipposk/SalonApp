"use client";
import {useEffect,useRef,useState} from "react";
import type { BoardCells, BoardColourSession } from "@/lib/hairBoardColour";

type Preview = {src:string;hex:string;url:string};
export function useLocalHairBoardColour(src:string,geometry:BoardCells|null,active:boolean){
 const [shade,setShade]=useState(""), [result,setResult]=useState<Preview|null>(null);
 const [status,setStatus]=useState<"idle"|"busy"|"missing"|"error">("idle");
 const [progress,setProgress]=useState<[number,number]>([0,0]);
 const session=useRef<{src:string;geometry:BoardCells;value:BoardColourSession}|null>(null);
 useEffect(()=>{
  if(!active||!src||!geometry){session.current=null;setResult(null);setStatus("idle");return;}
  if(!shade){setResult(null);setStatus("idle");return;}
  const ctrl=new AbortController();
  setStatus("busy");setProgress([0,geometry.count]);
  void (async()=>{
   try{
    if(session.current?.src!==src||session.current.geometry!==geometry){
      const {createBoardColourSession}=await import("@/lib/hairBoardColour");
      if(ctrl.signal.aborted)return;
      session.current={src,geometry,value:createBoardColourSession(src,geometry)};
    }
    const blob=await session.current.value.render(shade,ctrl.signal,(i,n)=>{
      if(!ctrl.signal.aborted)setProgress([i,n]);
    });
    if(ctrl.signal.aborted)return;
    if(!blob){setResult(null);setStatus("missing");return;}
    setResult({src,hex:shade,url:URL.createObjectURL(blob)});setStatus("idle");
   }catch{
    if(!ctrl.signal.aborted){session.current=null;setResult(null);setStatus("error");}
   }
  })();
  return ()=>ctrl.abort();
 },[src,geometry,active,shade]);
 useEffect(()=>()=>{if(result)URL.revokeObjectURL(result.url);},[result]);
 return {image:active&&shade&&result?.src===src?result.url:null,
  appliedShade:active&&shade&&result?.src===src?result.hex:"",
  shade,setShade,status,progress};
}
type ColourState=ReturnType<typeof useLocalHairBoardColour>;
const swatches=["#83563F","#AE583B","#C69B64","#EDE9E7","#ABB7C9","#7B48A6","#257C55","#3E6743","#A5CCAE"] as const;
export function HairShadeCopy({hex,el}:{hex:string;el:boolean}){
 const [copied,setCopied]=useState(false);
 const colour=hex.toUpperCase();
 useEffect(()=>{setCopied(false);},[colour]);
 if(!/^#[0-9A-F]{6}$/.test(colour))return null;
 return <span className="inline-flex items-center gap-1">
  <button type="button" className="rounded-full border border-line px-2 py-1 text-[11px] leading-5 text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
   aria-label={el?`Αντιγραφή ${colour}`:`Copy ${colour}`}
   onClick={()=>{void navigator.clipboard?.writeText(colour).then(()=>setCopied(true)).catch(()=>{});}}>{colour}</button>
  <span className="sr-only" role="status">{copied?(el?"Αντιγράφηκε":"Copied"):null}</span>
 </span>;
}
export function LocalHairBoardPalette({el,state,original,extra=[],disabled=false}:{el:boolean;state:ColourState;original?:string;extra?:string[];disabled?:boolean}){
 const [custom,setCustom]=useState("#ABB7C9");
 const base=original??(el?"Αρχικό":"Original");
 const group=el?"Χρώμα μαλλιών":"Hair colour";
 const colours=[...new Set([...extra.map(v=>v.toUpperCase()),...swatches])];
 const selected=colours.includes(state.shade);
 return <fieldset data-local-hair-colour disabled={disabled} className="mx-auto w-full max-w-[25rem] min-w-0 px-1 text-center">
  <legend className="sr-only">{group}</legend>
  <div className="flex items-center gap-0.5 overflow-x-auto overscroll-x-contain px-1 py-1 [scrollbar-width:thin] ">
   <button type="button" className="btn-ghost !min-h-11 shrink-0 !px-2 !py-1 text-xs" aria-pressed={!state.shade}
     onClick={()=>state.setShade("")}>{base}</button>
   {colours.map(v=><button type="button" key={v} aria-label={el?`Χρώμα ${v}`:`Colour ${v}`} aria-pressed={state.shade===v}
    data-local-shade={v} className="grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
    onClick={()=>state.setShade(v)}><span aria-hidden className={`size-6 rounded-full border border-line ${state.shade===v?"ring-2 ring-accent ring-offset-2 ring-offset-bg":""}`}
    style={{backgroundColor:v}}/></button>)}
   <label title={el?"Δικό σου χρώμα":"Custom colour"} className="relative grid size-11 shrink-0 place-items-center rounded-full focus-within:ring-2 focus-within:ring-accent">
    <span aria-hidden className="size-6 rounded-full border border-line" style={{background:state.shade&&!selected?custom:"conic-gradient(#db8585,#ecdc9d,#a7d6b3,#99bedc,#c5a1d0,#db8585)"}}/>
    <input type="color" aria-label={el?"Δικό σου χρώμα":"Custom colour"} value={custom} className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      onChange={e=>{const v=e.currentTarget.value.toUpperCase();setCustom(v);state.setShade(v);}}/>
   </label>
  </div>
  {state.shade&&<HairShadeCopy hex={state.shade} el={el}/>}
  <div role="status" aria-live="polite" className={state.status==="idle"||state.status==="busy"?"sr-only":"text-xs text-muted"}>
   {state.status==="busy"?(el?"Εφαρμογή χρώματος…":"Applying colour…"):state.status==="missing"?
    (el?"Δεν εντοπίστηκαν καθαρά τα μαλλιά.":"Hair wasn’t clear enough to change."):state.status==="error"?
    (el?"Δεν έγινε αλλαγή χρώματος σε αυτή τη συσκευή.":"Recolouring wasn’t available on this device."):null}
  </div>
 </fieldset>;
}
