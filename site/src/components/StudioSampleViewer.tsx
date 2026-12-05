"use client";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { CloseIcon } from "./Icons";
export type StudioSample={name:string;style:CSSProperties;masked?:boolean};
export function finishStudioExamples(grid:HTMLDetailsElement|null){
  if(!grid)return;
  grid.open=false;
  const studio=grid.closest("[data-try-on-studio]");
  requestAnimationFrame(()=>{
    const button=[...(studio?.querySelectorAll<HTMLButtonElement>("[data-studio-add-photo]")??[])].find(el=>!el.disabled&&el.getClientRects().length);
    if(!button){grid.querySelector("summary")?.focus({preventScroll:true});return;}
    button.focus({preventScroll:true});
    button.scrollIntoView({block:"nearest",behavior:"instant"});
    if(window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    button.getAnimations().filter(a=>a.id==="studio-photo-invite").forEach(a=>a.cancel());
    const pulse=button.animate([{transform:"translateY(0)"},{transform:"translateY(-5px)"},{transform:"translateY(0)"}],
      {duration:355,iterations:5,easing:"ease-in-out"});
    pulse.id="studio-photo-invite";
  });
}
export function StudioSampleViewer({items,index,onClose,onComplete,el}:{items:StudioSample[];index:number|null;onClose:()=>void;onComplete:()=>void;el:boolean}){
  const dialog=useRef<HTMLDialogElement>(null), rail=useRef<HTMLDivElement>(null), close=useRef<HTMLButtonElement>(null);
  const [active,setActive]=useState(0);
  const mouse=useRef<{id:number;x:number;left:number}|null>(null);
  const touching=useRef(false), positioned=useRef(false), timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const complete=useRef(onComplete);complete.current=onComplete;
  const count=items.length;
  const limit=count*2;
  const start=index===null?0:Math.min(count-1,Math.max(0,index));
  const order=index===null||!count?[]:Array.from({length:limit+1},(_,i)=>(i+start)%count);
  function finishAtEdge(){
    if(timer.current!==null)clearTimeout(timer.current);
    if(!positioned.current||touching.current||mouse.current||!count)return;
    timer.current=setTimeout(()=>{
      const node=rail.current;
      if(!node||!node.clientWidth||!dialog.current?.open||touching.current||mouse.current)return;
      const x=node.scrollLeft,w=node.clientWidth;
      if(Math.abs(x)<2||Math.abs(x-limit*w)<2)complete.current();
    },320);
  }
  const move=(i:number)=>{
    const node=rail.current;if(!node||!count)return;
    const target=Math.max(0,Math.min(i,limit));
    node.scrollTo({left:node.clientWidth*target,behavior:"instant"});
    setActive(target);
    finishAtEdge();
  };
  useLayoutEffect(()=>{
    const d=dialog.current;if(!d)return;
    if(index===null || !count){if(d.open)d.close();return;}
    if(!d.open)d.showModal();
    touching.current=false;mouse.current=null;positioned.current=false;
    move(count);close.current?.focus({preventScroll:true});
    // Resize preserves the current photo on device rotation. The viewer never advances on its own.
    const node=rail.current;if(!node)return;
    function checkStart(){
      if(node?.clientWidth&&Math.abs(node.scrollLeft-count*node.clientWidth)<2)positioned.current=true;
    }
    checkStart();
    const settleStart=requestAnimationFrame(()=>{
      if(!positioned.current){move(count);checkStart();}
    });
    let width=node.clientWidth;
    const resize=new ResizeObserver(()=>{const w=node.clientWidth;if(!w||!width||w===width)return;
      const previous=Math.max(0,Math.min(limit,Math.round(node.scrollLeft/width)));width=w;move(previous);});
    resize.observe(node);return ()=>{cancelAnimationFrame(settleStart);resize.disconnect();if(timer.current!==null)clearTimeout(timer.current);};
  },[index,count]);
  const prev=el?"Προηγούμενη φωτογραφία":"Previous photo",next=el?"Επόμενη φωτογραφία":"Next photo";
  return <dialog ref={dialog} data-studio-photo-viewer aria-label={el?"Φωτογραφίες":"Photos"}
    onCancel={e=>{e.preventDefault();e.stopPropagation();onClose();}}
    onClose={e=>{if(index!==null&&!e.currentTarget.open)onClose();}}
    onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();onClose();}else if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){e.preventDefault();e.stopPropagation();move(e.key==="Home"?0:e.key==="End"?limit:active+(e.key==="ArrowRight"?1:-1));}}}
    className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-black text-white backdrop:bg-black">
    {index!==null && <div className="flex h-full flex-col" style={{paddingTop:"env(safe-area-inset-top)",paddingBottom:"env(safe-area-inset-bottom)"}}>
      <div className="flex items-center justify-end px-3 py-1"><span className="sr-only" aria-live="polite">{items[order[active]]?.name}</span>
        <button ref={close} type="button" className="grid size-11 place-items-center" aria-label={el?"Κλείσιμο":"Close"} onClick={onClose}><CloseIcon size={22}/></button></div>
      <div ref={rail} data-viewer-track data-photo-rail tabIndex={0}
        onTouchStart={()=>{touching.current=true;if(timer.current!==null)clearTimeout(timer.current);}}
        onTouchEnd={()=>{touching.current=false;finishAtEdge();}} onTouchCancel={()=>{touching.current=false;finishAtEdge();}}
        onPointerDown={e=>{if(e.pointerType!=="mouse"||e.button!==0)return;const n=e.currentTarget;
          mouse.current={id:e.pointerId,x:e.clientX,left:n.scrollLeft};n.style.scrollSnapType="none";n.setPointerCapture(e.pointerId);}}
        onPointerMove={e=>{const drag=mouse.current;if(drag&&drag.id===e.pointerId)e.currentTarget.scrollLeft=drag.left+drag.x-e.clientX;}}
        onLostPointerCapture={e=>{if(!mouse.current||mouse.current.id!==e.pointerId)return;mouse.current=null;e.currentTarget.style.removeProperty("scroll-snap-type");move(Math.round(e.currentTarget.scrollLeft/e.currentTarget.clientWidth));}}
        onPointerUp={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}} role="region" aria-label={el?"Φωτογραφίες":"Photos"}
        onScroll={e=>{const rail=e.currentTarget;if(rail.clientWidth)setActive(Math.max(0,Math.min(limit,Math.round(rail.scrollLeft/rail.clientWidth))));finishAtEdge();}}
        className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {order.map((source,i)=>{const item=items[source];return <div key={i} data-viewer-slide={i} data-photo-index={source} aria-hidden={i!==active} className="relative flex h-full w-full shrink-0 snap-center select-none items-center justify-center">
          <div role="img" aria-label={item.name} style={{...item.style,maxWidth:"min(100vw, 82dvh)",maxHeight:"100%"}} className={item.masked?"w-full bg-no-repeat blur-lg":"w-full bg-no-repeat"}/>
          {item.masked && <span aria-hidden className="absolute grid size-12 place-items-center rounded-full bg-black/70 text-3xl">?</span>}
        </div>;})}
      </div>
      <div className="sr-only flex items-center justify-center gap-8 pb-1 text-[1.4rem] focus-within:not-sr-only sm:not-sr-only">
        <button type="button" className="size-11 disabled:opacity-25" aria-label={prev} disabled={!active} onClick={()=>move(active-1)}>‹</button>
        <button type="button" className="size-11 disabled:opacity-25" aria-label={next} disabled={active>=limit} onClick={()=>move(active+1)}>›</button>
      </div>
    </div>}
  </dialog>;
}
