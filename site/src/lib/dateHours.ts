export type ExceptionMode = "open"|"closed"|"weekly";
export type Hours = {open:string;close:string};
export type DateHours = {mode:ExceptionMode;hours:Hours|null};
export type DateHoursDraft = {mode:ExceptionMode;open:string;close:string};
const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
export function isHours(v:unknown):v is Hours {
 if(!v||typeof v!=="object")return false;
 const o=v as Record<string,unknown>;
 return typeof o.open==="string"&&typeof o.close==="string"&&time.test(o.open)&&time.test(o.close)&&o.open<o.close;
}
export function parseDateHours(raw:unknown):DateHours|null {
 if(!Array.isArray(raw)||raw.length!==1||!raw[0]||typeof raw[0]!=="object")return null;
 const x=raw[0] as Record<string,unknown>;
 if(x.mode!=="open"&&x.mode!=="closed"&&x.mode!=="weekly")return null;
 if(x.mode==="open"&&!isHours(x.hours))return null;
 if(x.mode==="closed"&&x.hours!==null)return null;
 if(x.mode==="weekly"&&x.hours!==null&&!isHours(x.hours))return null;
 return {mode:x.mode,hours:x.hours as Hours|null};
}
export function validDate(day:string) {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
 const d=new Date(day+"T12:00:00Z");
 return Number.isFinite(+d)&&d.toISOString().slice(0,10)===day;
}
export function dateHoursPayload(staff:string,day:string,draft:DateHoursDraft) {
 if(!staff||!validDate(day)||!["open","closed","weekly"].includes(draft.mode))return null;
 if(draft.mode==="open"&&!isHours(draft))return null;
 return {p_staff:staff,p_day:day,p_mode:draft.mode,p_open:draft.mode==="open"?draft.open:null,p_close:draft.mode==="open"?draft.close:null};
}
export function draftFromHours(v:DateHours, fallback:Hours={open:"09:00",close:"21:00"}):DateHoursDraft {
 return {mode:v.mode,open:v.hours?.open??fallback.open,close:v.hours?.close??fallback.close};
}
