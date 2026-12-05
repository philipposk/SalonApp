"use client";
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useLang } from "./Lang";

const STORE="emily-hair-archive-receipts-v1";
export type ArchiveReceipt={ref:string;deletionToken:string;expiresAt?:string};
const valid=(x:unknown):x is ArchiveReceipt=>{
  if(!x||typeof x!=="object")return false;
  const r=x as ArchiveReceipt;
  return typeof r.ref==="string"&&/^[a-f0-9-]{36}$/.test(r.ref)&&typeof r.deletionToken==="string"&&/^[A-Za-z0-9_-]{43}$/.test(r.deletionToken)
    &&(r.expiresAt===undefined||typeof r.expiresAt==="string"&&Date.parse(r.expiresAt)>Date.now());
};
function read():ArchiveReceipt[]{
  try{const x=JSON.parse(localStorage.getItem(STORE)??"[]");if(!Array.isArray(x))return [];const next=x.filter(valid);if(next.length!==x.length)write(next);return next;}
  catch{return [];}
}
function write(items:ArchiveReceipt[]){try{localStorage.setItem(STORE,JSON.stringify(items));}catch{/* same-tab deletion still works */}}

export function HairArchiveControls({receipt}:{receipt:ArchiveReceipt|null}){
  const el=useLang()==="el";
  const [items,setItems]=useState<ArchiveReceipt[]>([]),[busy,setBusy]=useState(""),[status,setStatus]=useState("");
  useEffect(()=>{
    const next=read();
    if(valid(receipt)&&!next.some(x=>x.ref===receipt.ref)){next.unshift({...receipt,expiresAt:receipt.expiresAt??new Date(Date.now()+30*86400000).toISOString()});write(next);}
    setItems(next);
  },[receipt]);
  if(!items.length&&!status)return null;
  async function remove(r:ArchiveReceipt){
    const c=sb();if(!c||busy)return;
    setBusy(r.ref);setStatus("");
    try{
      const {data,error}=await c.rpc("hair_grid_archive_delete",{p_ref:r.ref,p_token:r.deletionToken});
      if(error||data!==true){setStatus(el?"Η διαγραφή δεν επιβεβαιώθηκε.":"Deletion wasn’t confirmed.");return;}
      const next=items.filter(x=>x.ref!==r.ref);write(next);setItems(next);
      setStatus(el?"Το αντίγραφο διαγράφηκε.":"The copy was deleted.");
    }catch{setStatus(el?"Η διαγραφή δεν επιβεβαιώθηκε.":"Deletion wasn’t confirmed.");}
    finally{setBusy("");}
  }
  return <div className="mx-auto max-w-sm text-center text-xs text-muted">
    {status&&<p role="status">{status}</p>}
    {!!items.length&&<details className="text-center">
      <summary className="cursor-pointer py-2">{el?"Τα αποθηκευμένα αντίγραφά μου":"My saved salon copies"}</summary>
      <ul className="divide-y divide-line">
        {items.map((r)=><li className="flex items-center justify-between gap-2 py-1" key={r.ref}>
          <span>{r.expiresAt?new Date(r.expiresAt).toLocaleDateString(el?"el-GR":"en-GB"):(el?"Μη επιβεβαιωμένο":"Unconfirmed")}</span>
          <button type="button" className="btn-ghost min-h-11" disabled={!!busy} onClick={()=>void remove(r)}>{el?"Διαγραφή αντιγράφου":"Delete copy"}</button>
        </li>)}
      </ul>
    </details>}
  </div>;
}
