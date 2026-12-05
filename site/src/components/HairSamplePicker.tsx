"use client";
import { useRef, useState, type CSSProperties } from "react";
import { GRID_LOOK_IDS, type GridLook } from "@/lib/hairGrid";
import { CloseIcon } from "./Icons";

const examples = [
  {sheet:"/studio-hair-woman-4x5.webp",el:"Γυναίκα",en:"Woman"},
  {sheet:"/studio-hair-greek-4x5.webp",el:"Γυναίκα, καστανά μαλλιά",en:"Woman, chestnut hair"},
  {sheet:"/studio-hair-man-4x5.webp",el:"Άντρας",en:"Man"},
  {sheet:"/studio-hair-bronde-4x5.webp",el:"Γυναίκα, καστανόξανθα μαλλιά",en:"Woman, bronde hair"},
] as const;
const boundPage=(page:number)=>Math.min(examples.length-1,Math.max(0,page));
const cells = [null, ...GRID_LOOK_IDS] as const;
const tileStyle = (sheet:string, i:number):CSSProperties => ({
  backgroundImage:`url(${sheet})`, backgroundSize:"400% 500%", aspectRatio:"1",
  backgroundPosition:`${(i%4)*100/3}% ${Math.floor(i/4)*25}%`,
});

export function HairSamplePicker({el,looks,max,label,onChoose,busy}:{el:boolean;looks:GridLook[];max:number;label:(id:GridLook)=>string;onChoose:(id:GridLook)=>void;busy:boolean}) {
  const scroller=useRef<HTMLDivElement>(null);
  const [page,setPage]=useState(0);
  const name=el?"Παραδείγματα κουρεμάτων":"Haircut examples", close=el?"Κλείσιμο προεπισκόπησης":"Close preview";
  const original=el?"Πριν":"Original", names=examples.map(example=>el?example.el:example.en);
  function go(p:number){const e=scroller.current;if(e)e.scrollTo({left:e.clientWidth*boundPage(p),behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});}
  return <details data-studio-example className="group mx-auto w-full max-w-[25rem]" onToggle={e=>{if(e.currentTarget.open && scroller.current){scroller.current.scrollLeft=0;setPage(0);}}}>
    <summary className="salon-control mx-auto block w-full cursor-pointer list-none rounded-xl marker:content-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
      <span className="sr-only group-open:hidden">{name}</span><span className="sr-only hidden group-open:block">{close}</span>
      <span data-studio-thumbnails aria-hidden className="block overflow-hidden rounded-xl group-open:hidden">
        <span className="emily-hair-film flex w-max">{[0,1].map(copy=><span key={copy} className="flex shrink-0 gap-1 pr-1">{examples.flatMap(({sheet})=>cells.map((_,i)=><span key={sheet+i} style={tileStyle(sheet,i)} className="block w-10 shrink-0 rounded-md bg-soft bg-no-repeat sm:w-12"/>))}</span>)}</span>
      </span>
      <span aria-hidden className="ml-auto hidden h-11 w-11 place-items-center text-muted group-open:grid"><CloseIcon size={19}/></span>
    </summary>
    <div ref={scroller} tabIndex={0} role="region" aria-label={name} aria-roledescription={el?"καρουζέλ":"carousel"} onKeyDown={e=>{
      if(["ArrowRight","ArrowLeft","Home","End"].includes(e.key)){
        e.preventDefault();e.currentTarget.focus({preventScroll:true});
        go(e.key==="Home"?0:e.key==="End"?examples.length-1:page+(e.key==="ArrowRight"?1:-1));
      }
    }} onScroll={e=>{const region=e.currentTarget;if(region.clientWidth)setPage(boundPage(Math.round(region.scrollLeft/region.clientWidth)));}}
      className="flex w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {examples.map(({sheet},p)=><div key={sheet} data-sample-grid aria-label={names[p]} ref={e=>{if(e)e.inert=p!==page;}} aria-hidden={p!==page}
        className="grid w-full shrink-0 snap-center grid-cols-4 gap-[2px]">
        {cells.map((id,i)=>{
          const style=tileStyle(sheet,i);
          if(!id)return <span key={i} data-sample-cell={i} style={style} role="img" aria-label={original} className="relative rounded-md bg-soft bg-no-repeat">
            <span aria-hidden className="absolute bottom-1 left-1 rounded bg-black/65 px-1 text-[10px] text-white">{original}</span></span>;
          const selected=looks.includes(id);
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
      <span role="status" className="text-right text-xs tabular-nums text-muted"><span className="sr-only">{el?"Επιλεγμένα κουρέματα":"Selected styles"}: </span>{looks.length}/{max}</span>
    </div>
    <style>{`@keyframes emily-hair-scroll{from{transform:translateX(0)}to{transform:translateX(-50%)}}
      .emily-hair-film{animation:emily-hair-scroll ${69*examples.length}s linear infinite}
      summary:focus-visible .emily-hair-film{animation-play-state:paused}
      @media(hover:hover){summary:hover .emily-hair-film{animation-play-state:paused}}
      @media(prefers-reduced-motion:reduce){.emily-hair-film{animation:none}}`}</style>
  </details>;
}
