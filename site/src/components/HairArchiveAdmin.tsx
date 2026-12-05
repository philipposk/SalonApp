"use client";
import { useState } from "react";
import { sb } from "@/lib/supabase";
import { useLang } from "./Lang";

type Row={ref:string;created_at:string;expires_at:string;bytes:number};
const rowOk=(x:unknown):x is Row=>{
  if(!x||typeof x!=="object")return false;
  const r=x as Row;
  return typeof r.ref==="string"&&/^[a-f0-9-]{36}$/.test(r.ref)&&typeof r.created_at==="string"
    &&Number.isFinite(Date.parse(r.created_at))&&typeof r.expires_at==="string"&&Number.isFinite(Date.parse(r.expires_at));
};

export function HairArchiveAdmin(){
  const el=useLang()==="el", [rows,setRows]=useState<Row[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[page,setPage]=useState(0),[confirm,setConfirm]=useState("");
  const fail=el?"Δεν ολοκληρώθηκε.":"Couldn’t complete that.";
  async function load(page=0){
    const c=sb();if(!c||busy)return;
    setBusy(true);setError("");setConfirm("");
    try{
      const {data,error}=await c.rpc("hair_grid_archive_list",{p_limit:50,p_offset:page*50});
      if(error||!Array.isArray(data)){setError(fail);return;}
      setRows(data.filter(rowOk));setPage(page);
    }catch{setError(fail);}finally{setBusy(false);}
  }
  async function action(r:Row,remove:boolean){
    const c=sb();if(!c||busy)return;
    if(remove&&confirm!==r.ref){setConfirm(r.ref);return;}
    setBusy(true);setError("");setConfirm("");
    try{
      if(remove){
        const {data,error}=await c.rpc("hair_grid_archive_delete",{p_ref:r.ref,p_token:null});
        if(error||data!==true){setError(fail);return;}
        setRows(old=>old?.filter(x=>x.ref!==r.ref)??null);return;
      }
      const {data,error}=await c.rpc("hair_grid_archive_download",{p_ref:r.ref});
      if(error||typeof data!=="string"||!data.startsWith("/9j/")||data.length>4_000_000){setError(fail);return;}
      const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
      const url=URL.createObjectURL(new Blob([bytes],{type:"image/jpeg"}));
      const a=document.createElement("a");a.href=url;a.download=`emily-hair-${r.ref}.jpg`;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
    }catch{setError(fail);}finally{setBusy(false);}
  }
  const time=(x:string)=>new Intl.DateTimeFormat(el?"el-GR":"en-GB",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Athens"}).format(new Date(x));
  return <details className="rounded-2xl border border-line p-3" onToggle={e=>{if(e.currentTarget.open&&!rows&&!error)void load();if(!e.currentTarget.open){setRows(null);setError("");setConfirm("");}}}>
    <summary className="cursor-pointer font-medium">{el?"Αποθηκευμένες δοκιμές μαλλιών":"Saved hair previews"}</summary>
    {error&&<p role="alert" className="mt-2 text-sm text-accent">{error}</p>}
    {rows&&!rows.length&&<p className="mt-2 text-sm text-muted">{el?"Κανένα αντίγραφο.":"No copies."}</p>}
    {!!rows?.length&&<ul className="divide-y divide-line">
      {rows.map(r=><li key={r.ref} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
        <span>{time(r.created_at)} <span className="text-muted">{el?"Λήξη":"Expires"}: {time(r.expires_at)}</span></span>
        <span className="flex flex-wrap gap-1">
          <button type="button" className="btn-ghost" disabled={busy} onClick={()=>void action(r,false)}>{el?"Λήψη":"Download"}</button>
          <button type="button" className="btn-ghost" disabled={busy} onClick={()=>void action(r,true)}>
            {confirm===r.ref?(el?"Επιβεβαίωση διαγραφής":"Confirm deletion"):(el?"Διαγραφή":"Delete")}
          </button>
        </span>
      </li>)}
    </ul>}
    <div className="mt-2 flex gap-1">
      <button type="button" className="btn-ghost" disabled={busy} onClick={()=>void load(page)}>{el?"Ανανέωση":"Refresh"}</button>
      {page>0&&<button type="button" className="btn-ghost" disabled={busy} onClick={()=>void load(page-1)}>{el?"Προηγούμενη":"Previous"}</button>}
      {rows?.length===50&&<button type="button" className="btn-ghost" disabled={busy} onClick={()=>void load(page+1)}>{el?"Επόμενη":"Next"}</button>}
    </div>
  </details>;
}
