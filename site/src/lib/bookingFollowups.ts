export const FOLLOWUP_TAGS=["confirmation","reschedule","call"] as const;
export type FollowupTag=typeof FOLLOWUP_TAGS[number];
export type Followup={booking_id:string;tags:FollowupTag[];note:string;resolved:boolean;revision:string};
export type FollowupFilter="all"|"open"|"resolved"|FollowupTag;
export const emptyFollowup=(id:string):Followup=>({booking_id:id,tags:[],note:"",resolved:false,revision:"0"});
export function isFollowup(x:unknown):x is Followup {
 if(!x||typeof x!=="object")return false;
 const r=x as Record<string,unknown>;
 return typeof r.booking_id==="string"&&Array.isArray(r.tags)&&r.tags.every(t=>FOLLOWUP_TAGS.includes(t))&&
 typeof r.note==="string"&&r.note.length<=1000&&typeof r.resolved==="boolean"&&typeof r.revision==="string"&&/^\d+$/.test(r.revision);
}
export function matchesFollowup(x:Followup|undefined,mode:FollowupFilter){
 if(mode==="all")return true;
 if(!x)return false;
 const has=x.tags.length>0;
 if(mode==="resolved")return x.resolved && (has||!!x.note.trim());
 if(mode==="open")return !x.resolved&&has;
 return !x.resolved&&x.tags.includes(mode);
}
// Only explicit existing note prefixes count as a suggestion. The note isn't
// changed or copied into staff-only notes, and no suggestion saves by itself.
export function followupSuggestion(note:string|null|undefined):FollowupTag|null{
 const s=(note??"").normalize("NFD").replace(/\p{M}/gu,"").trimStart().toLowerCase();
 const tests:[FollowupTag,RegExp][]=[
  ["confirmation",/^(εκκρεμει επιβεβαιωση|pending confirmation|needs confirmation)(?:\s*[:–—-]|\s*$)/],
  ["reschedule",/^(χρειαζεται αλλαγη|needs rescheduling|needs reschedule)(?:\s*[:–—-]|\s*$)/],
  ["call",/^(να επικοινωνησουμε|να τηλεφωνησουμε|call client|please call)(?:\s*[:–—-]|\s*$)/],
 ];
 return tests.find(([,p])=>p.test(s))?.[0]??null;
}
