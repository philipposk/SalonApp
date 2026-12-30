"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { gridLook } from "@/lib/hairGrid";
import { GRID_LOOK_IDS, HAIR_DESCRIPTION_MAX, hairDescriptionKey, isGridLook, normalizeHairDescription, type HairCatalogItem } from "@/lib/hairCustomCatalog";
import { StudioSampleViewer, finishStudioExamples } from "./StudioSampleViewer";
import { CloseIcon } from "./Icons";
import { LocalHairBoardPalette, useLocalHairBoardColour } from "./LocalHairBoardColour";

const examples = [
  {sheet:"/studio-hair-woman-4x5.webp",el:"Γυναίκα",en:"Woman"},
  {sheet:"/studio-hair-greek-4x5.webp",el:"Γυναίκα, καστανά μαλλιά",en:"Woman, chestnut hair"},
  {sheet:"/studio-hair-man-4x5.webp",el:"Άντρας",en:"Man"},
  {sheet:"/studio-hair-bronde-4x5.webp",el:"Γυναίκα, καστανόξανθα μαλλιά",en:"Woman, bronde hair"},
] as const;
const boundPage=(page:number)=>Math.min(examples.length-1,Math.max(0,page));
const cells = [null, ...GRID_LOOK_IDS] as const;
const sampleGeometry={cols:4,rows:5,start:1,count:19};
const tileStyle = (sheet:string, i:number):CSSProperties => ({
  backgroundImage:`url(${sheet})`, backgroundSize:"400% 500%", aspectRatio:"1",
  backgroundPosition:`${(i%4)*100/3}% ${Math.floor(i/4)*25}%`,
});

type Look = {id:string;description?:string;replacedId?:string};
type Props = {el:boolean;looks:Look[];catalog:HairCatalogItem[];max:number;fixed:boolean;label:(id:string)=>string;onChoose:(id:string)=>void;busy:boolean;customEnabled:boolean;always:boolean;
  onSaveCustom:(replace:string|null,description:string)=>void;onRemoveCustom:(id:string)=>void};
type Editor = {edit:string|null;replace:string;description:string};
const questionTile="relative isolate grid size-14 min-w-0 place-items-center overflow-hidden rounded-md border border-line bg-soft focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent disabled:opacity-70";
const questionIcon=<span aria-hidden className="relative grid size-6 place-items-center rounded-full bg-bg/80 text-base font-semibold leading-none text-ink">?</span>;

export function HairSamplePicker({el,looks,catalog,max,fixed,label,onChoose,busy,customEnabled,always,onSaveCustom,onRemoveCustom}:Props) {
  const scroller=useRef<HTMLDivElement>(null), details=useRef<HTMLDetailsElement>(null);
  const [page,setPage]=useState(0),[expanded,setExpanded]=useState(false);
  const sampleColour=useLocalHairBoardColour(examples[page].sheet,sampleGeometry,expanded);
  const art=(sheet:string,i:number)=>i>0&&sheet===examples[page].sheet&&sampleColour.image?sampleColour.image:sheet;
  useEffect(()=>{
    const node=details.current;if(!node)return;
    const toggle=()=>{setExpanded(node.open);if(node.open&&scroller.current){scroller.current.scrollLeft=0;setPage(0);}};
    node.addEventListener("toggle",toggle);toggle();
    return ()=>node.removeEventListener("toggle",toggle);
  },[]);

  // Without the personal preview the samples are all there is: no closed strip over an empty page.
  useEffect(()=>{if(always&&details.current)details.current.open=true;},[always]);

  const [openPhoto,setOpenPhoto]=useState<number|null>(null);
  const summary=useRef<HTMLElement|null>(null), photoTrigger=useRef<HTMLElement|null>(null);
  const editorDialog=useRef<HTMLDialogElement>(null), [editor,setEditor]=useState<Editor|null>(null);
  const [editorError,setEditorError]=useState("");
  useEffect(()=>{
    const d=editorDialog.current;if(editor && d && !d.open)d.showModal();else if(!editor && d?.open)d.close();
  },[editor]);
  const slots=new Map(looks.filter(l=>l.replacedId).map(l=>[l.replacedId,l]));
  const enrolled=new Set(catalog.map(l=>l.id));
  const selectedIds=new Set(looks.map(l=>l.id));
  const choiceName=(l:Look)=>l.description??label(l.id);
  const own=el?"Δικό σου κούρεμα":"Your own hairstyle", edit=el?"Επεξεργασία":"Edit";
  const free=looks.length<max, editing=editor && !!editor.edit;
  const needsSlot=!!editor && !editing && (!free||fixed) && looks.length>0;
  function openEditor(look?:Look){
    if(!customEnabled || busy)return;
    const replace=look?.id??(!fixed && free?"":looks[looks.length-1]?.id??"");
    setEditorError("");setEditor({edit:look?.id??null,replace,description:look?.description??""});
  }
  function save() {
    if(!editor || busy || !customEnabled)return;
    const description=normalizeHairDescription(editor.description);
    if(!description){setEditorError(el?"Περίγραψε μόνο το μήκος, το σχήμα ή την υφή των μαλλιών.":"Describe only the hair’s length, shape or texture.");return;}
    const replace=editor.edit||editor.replace||null;
    const canonical=hairDescriptionKey(description);
    const duplicate=looks.some(l=>{
      if(l.id===replace)return false;
      const item=catalog.find(i=>i.id===l.id), related=l.description?[l.description]:[l.id,label(l.id)];
      if(!l.description && isGridLook(l.id))related.push(gridLook(l.id).name);
      if(!l.description && item && "description" in item)related.push(item.description);
      return related.some(v=>hairDescriptionKey(v)===canonical);
    });
    if(duplicate){setEditorError(el?"Το έχεις ήδη επιλέξει.":"You’ve already selected that look.");return;}
    onSaveCustom(replace,description);setEditor(null);
  }
  const name=el?"Παραδείγματα κουρεμάτων":"Haircut examples", close=el?"Κλείσιμο προεπισκόπησης":"Close preview";
  const original=el?"Πριν":"Original", names=examples.map(example=>el?example.el:example.en);
  const pictures=examples.flatMap(example=>cells.map((id,i)=>({name:id?(slots.get(id)?.description??label(id)):original,masked:!!id&&slots.has(id),style:{...tileStyle(art(example.sheet,i),i),aspectRatio:"5 / 6"}})));
  function enlarge(index:number,target:HTMLElement){photoTrigger.current=target;setOpenPhoto(index);}
  function dismissPhoto(){setOpenPhoto(null);requestAnimationFrame(()=>{
    const trigger=photoTrigger.current;
    if(trigger?.isConnected && trigger.offsetParent!==null)trigger.focus({preventScroll:true});
    else summary.current?.focus({preventScroll:true});
  });}
  function go(p:number,keyboard=false){
    const e=scroller.current;if(!e)return;const next=boundPage(p);
    if(keyboard){e.scrollLeft=e.clientWidth*next;setPage(next);}
    else e.scrollTo({left:e.clientWidth*next,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  }
  return <details ref={details} data-studio-example data-always-open={always||undefined} className="group mx-auto w-full max-w-[25rem]">
    <summary ref={el=>{summary.current=el}} className={`${always?"hidden":"block"} salon-control mx-auto w-full cursor-pointer list-none rounded-xl marker:content-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden`}>
      <span className="sr-only group-open:hidden">{name}</span><span className="sr-only hidden group-open:block">{close}</span>
      <span data-studio-thumbnails aria-hidden className="block overflow-hidden rounded-xl group-open:hidden">
        <span className="emily-hair-film flex w-max">{[0,1].map(copy=><span key={copy} className="flex shrink-0 gap-1 pr-1">{examples.flatMap(({sheet})=>cells.map((_,i)=><span key={sheet+i} data-film-cell={i} onClick={fixed?e=>{
          e.preventDefault();const details=summary.current?.closest("details");if(details)details.open=true;
          enlarge(examples.findIndex(ex=>ex.sheet===sheet)*cells.length+i,summary.current??e.currentTarget);
        }:undefined} style={tileStyle(sheet,i)} className="block w-10 shrink-0 rounded-md bg-soft bg-no-repeat sm:w-12"/>))}</span>)}</span>
      </span>
      <span aria-hidden className="ml-auto hidden h-11 w-11 place-items-center text-muted group-open:grid"><CloseIcon size={19}/></span>
    </summary>
    <LocalHairBoardPalette el={el} state={sampleColour}/>
    <div ref={scroller} tabIndex={0} role="region" aria-label={name} aria-roledescription={el?"καρουζέλ":"carousel"} onKeyDown={e=>{
      if(["ArrowRight","ArrowLeft","Home","End"].includes(e.key)){
        e.preventDefault();e.currentTarget.focus({preventScroll:true});
        go(e.key==="Home"?0:e.key==="End"?examples.length-1:page+(e.key==="ArrowRight"?1:-1),true);
      }
    }} onScroll={e=>{const region=e.currentTarget;if(region.clientWidth)setPage(boundPage(Math.round(region.scrollLeft/region.clientWidth)));}}
      className="flex w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {examples.map(({sheet},p)=><div key={sheet} data-sample-grid aria-label={names[p]} ref={e=>{if(e)e.inert=p!==page;}} aria-hidden={p!==page}
        className="grid w-full shrink-0 snap-center grid-cols-4 gap-[2px]">
        {cells.map((id,i)=>{
          const style=tileStyle(art(sheet,i),i);
          if(!id && fixed)return <button type="button" key={i} data-sample-cell={i} aria-label={original} aria-haspopup="dialog" style={style}
            className="relative rounded-md bg-soft bg-no-repeat" onClick={e=>enlarge(p*cells.length+i,e.currentTarget)}>
            <span aria-hidden className="absolute bottom-1 left-1 rounded bg-black/65 px-1 text-[10px] text-white">{original}</span></button>;
          if(!id)return <span key={i} data-sample-cell={i} style={style} role="img" aria-label={original} className="relative rounded-md bg-soft bg-no-repeat">
            <span aria-hidden className="absolute bottom-1 left-1 rounded bg-black/65 px-1 text-[10px] text-white">{original}</span></span>;
          const substituted=slots.get(id);
          if(fixed){
            return <button type="button" key={id} aria-haspopup="dialog" onClick={e=>enlarge(p*cells.length+i,e.currentTarget)}
              aria-label={substituted?choiceName(substituted):label(id)} data-sample-cell={i} data-example-look={id}
              className={substituted?`${questionTile} !size-auto`:"relative rounded-md bg-soft bg-no-repeat"} style={substituted?{aspectRatio:1}:style}>
              {substituted && <><span aria-hidden style={style} className="absolute inset-0 scale-110 bg-no-repeat blur-lg"/>{questionIcon}</>}
            </button>;
          }
          if(substituted)return <button type="button" key={id} data-sample-cell={i} data-custom-slot={id} aria-label={`${edit}: ${choiceName(substituted)}`}
            disabled={!customEnabled || busy} onClick={()=>openEditor(substituted)} style={{aspectRatio:1}} className={`${questionTile} !size-auto`}>
            <span aria-hidden style={style} className="absolute inset-0 scale-110 bg-no-repeat blur-lg"/>{questionIcon}</button>;
          if(!enrolled.has(id))return <span key={id} data-sample-cell={i} style={style} aria-hidden className="rounded-md bg-soft bg-no-repeat opacity-55"/>;
          const selected=selectedIds.has(id);
          return <button type="button" key={id} style={style} data-sample-cell={i} data-look-id={id} aria-label={label(id)} title={label(id)}
            aria-pressed={selected} disabled={busy || (!selected && looks.length>=max)} onClick={()=>onChoose(id)}
            className="relative rounded-md bg-soft bg-no-repeat focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent disabled:opacity-70">
            {selected && <span aria-hidden className="absolute bottom-1 right-1 grid size-4 place-items-center rounded-full bg-black/60 text-[10px] text-white">✓</span>}
          </button>;
        })}
      </div>)}
    </div>
    <div className="grid grid-cols-[1fr_auto_1fr] items-center">
      <span/><div className="flex justify-center">{names.map((n,p)=><button type="button" key={n} aria-label={n} aria-pressed={page===p} onClick={()=>go(p)} className="grid size-11 place-items-center"><span aria-hidden className={`size-1.5 rounded-full ${p===page?"bg-accent":"bg-muted/40"}`}/></button>)}</div>
      {!fixed && <span role="status" className="text-right text-xs tabular-nums text-muted"><span className="sr-only">{el?"Επιλεγμένα κουρέματα":"Selected styles"}: </span>{looks.length}/{max}</span>}
    </div>
    <div className="flex flex-wrap justify-center gap-1">
      {catalog.map(item=>{
        if(!("name" in item))return null;
        const substituted=slots.get(item.id), name=substituted?choiceName(substituted):item.name;
        const selected=selectedIds.has(item.id)||!!substituted;
        if(fixed)return selected&&!substituted?<span key={item.id} data-salon-look={item.id} className="self-center text-xs text-muted">{item.name}</span>:null;
        return <button type="button" key={item.id} data-salon-look={item.id} data-custom-slot={substituted?item.id:undefined}
          aria-label={substituted?`${edit}: ${name}`:name} title={name} aria-pressed={selected}
          disabled={busy || (substituted?!customEnabled:!selected && !free)} onClick={()=>substituted?openEditor(substituted):onChoose(item.id)}
          className={`${questionTile} ${substituted?"":"!h-auto !min-h-14 !w-auto max-w-[8rem] gap-0.5 px-2 py-1"}`}>
          {questionIcon}{!substituted && <span aria-hidden className="min-w-0 break-words text-center text-[10px] leading-tight">{item.name}</span>}
          {selected && <span aria-hidden className="absolute bottom-0.5 right-0.5 text-xs text-accent">✓</span>}</button>;
      })}
      {looks.filter(l=>l.description&&(fixed||!l.replacedId)).map(l=><button type="button" key={l.id} data-custom-slot={l.id}
        aria-label={`${edit}: ${choiceName(l)}`} title={choiceName(l)} disabled={!customEnabled || busy} onClick={()=>openEditor(l)}
        className={questionTile}>{questionIcon}<span aria-hidden className="absolute bottom-0.5 right-0.5 text-xs text-accent">✓</span></button>)}
      {customEnabled && <button type="button" aria-label={own} onClick={()=>openEditor()} disabled={busy} data-add-custom-hair
        className={`${questionTile} border-dashed`}>{questionIcon}</button>}
    </div>
    <StudioSampleViewer items={pictures} el={el} index={openPhoto} onClose={dismissPhoto} onComplete={()=>{
      if(always){dismissPhoto();return;}
      setOpenPhoto(null);finishStudioExamples(summary.current?.closest("details")??null);
    }}/>
    <dialog ref={editorDialog} aria-label={own} data-custom-hair-editor
      onClose={e=>{if(!e.currentTarget.open)setEditor(null);}} onKeyDown={e=>{if(e.key==="Escape")e.stopPropagation();}}
      className="m-auto w-[min(92vw,25rem)] rounded-2xl bg-bg p-4 text-ink backdrop:bg-black/65">
      {editor && <form onSubmit={e=>{e.preventDefault();save();}} className="grid gap-3">
        <div className="flex items-center justify-between"><span className="text-sm font-medium">{own}</span>
          <button type="button" aria-label={el?"Κλείσιμο":"Close"} className="grid size-11 place-items-center rounded-full" onClick={()=>setEditor(null)}><CloseIcon size={19}/></button>
        </div>
        {needsSlot && <select aria-label={el?"Αντικατάσταση κουρέματος":"Replace hairstyle"} className="input min-w-0" value={editor.replace}
          onChange={e=>{setEditor({...editor,replace:e.currentTarget.value});setEditorError("");}}>
          {free && <option value="">{el?"Νέα θέση":"New slot"}</option>}{looks.map((l,i)=><option key={l.id} value={l.id}>{i+1}. {choiceName(l)}</option>)}</select>}
        <input type="text" autoFocus autoComplete="off" autoCorrect="off" maxLength={HAIR_DESCRIPTION_MAX} className="input min-w-0"
          aria-label={el?"Περιγραφή κουρέματος":"Hairstyle description"} placeholder={el?"π.χ. κοντό καρέ":"e.g. buzz cut"}
          value={editor.description} onChange={e=>{setEditor({...editor,description:e.currentTarget.value});setEditorError("");}} />
        {editorError && <p role="alert" className="text-sm text-accent">{editorError}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {editor.edit && <button type="button" className="btn-ghost" onClick={()=>{onRemoveCustom(editor.edit!);setEditor(null);}}>{el?"Αφαίρεση":"Remove"}</button>}
          <button type="submit" className="btn-primary" disabled={!editor.description.trim()||busy||!customEnabled}>{el?"Επιλογή":"Apply"}</button>
        </div>
      </form>}
    </dialog>
    <style>{`@keyframes emily-hair-scroll{from{transform:translateX(0)}to{transform:translateX(-50%)}}
      .emily-hair-film{animation:emily-hair-scroll ${69*examples.length}s linear infinite}
      summary:focus-visible .emily-hair-film{animation-play-state:paused}
      @media(hover:hover){summary:hover .emily-hair-film{animation-play-state:paused}}
      @media(prefers-reduced-motion:reduce){.emily-hair-film{animation:none}}`}</style>
  </details>;
}
