import {deviceAction,deviceBookingsEnabled} from "./deviceBookings";
import {getDateStarts,readDateStarts,type DateAvailabilityQuery} from "./dateAvailability";
// Keep the site's normal path unchanged; only a saved, tokenless reschedule needs the cookie relay.
export async function deviceDateStarts(q:DateAvailabilityQuery){
 if(deviceBookingsEnabled && q.move && !q.move.token)return readDateStarts(q,async p=>{
  const r=await deviceAction("times",{id:q.move!.id,artist:q.artist,from:p.p_from,days:p.p_days});return r.ok?r.times||null:null;
 });
 return getDateStarts(q);
}
