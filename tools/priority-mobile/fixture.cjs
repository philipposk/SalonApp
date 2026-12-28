const http=require('node:http');
const hours=Array(7).fill({open:'09:00',close:'17:00'}),people=['artist','other'].map((id,i)=>({id,slug:id,name:i?'Fixture Other':'Fixture Artist',title:'Technician',bio:'',specialties:[],service_ids:['nail'],photo_url:null,gallery:[],instagram:null,hours,sort:i}));
const calls=[];let flexible=false,enabled=true,blockNamed=false,priorityAt="";const seen=new Set();
const server=http.createServer(async(req,res)=>{
 res.setHeader("Access-Control-Allow-Origin","http://127.0.0.1:48374");res.setHeader("Access-Control-Allow-Methods","GET,POST,OPTIONS");res.setHeader("Access-Control-Allow-Headers",req.headers['access-control-request-headers']||'*');res.setHeader('content-type','application/json'); if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
 let raw='';for await(const chunk of req)raw+=chunk;const b=raw?JSON.parse(raw):{},u=new URL(req.url,'http://127.0.0.1:48373'),n=u.pathname.split('/').pop();let d=[];
 if(n==='site_settings')d=[{data:{hours,slot_step_minutes:30,booking_window_days:14,flexible_reassignment_enabled:enabled,verify_email:false,simple:true}}];
 else if(n==='site_staff_public')d=people;
 else if(n==='site_staff'){const actor=JSON.parse(Buffer.from(req.headers.authorization.split('.')[1],'base64url')).email.split('@')[0];d=[{...people.find(p=>p.id===actor),active:true,email:actor+'@fixture.invalid'}];}
 else if(n==='site_assignment_notices'||n==='site_ack_assignment_notice'){
  const actor=JSON.parse(Buffer.from(req.headers.authorization.split('.')[1],'base64url')).email.split('@')[0];
  if(n==='site_ack_assignment_notice'){seen.add(actor);d=true;}
  else d=seen.has(actor)?[]:[{event_id:1,starts_at:new Date(Date.now()+86400000).toISOString(),direction:actor==='artist'?'released':'received',changed_at:new Date().toISOString()}];
 }
 else if(n==='site_priority_enabled')d=enabled;
 else if(n==='site_named_priority_starts')d=blockNamed&&b.p_staff==='artist'?[{starts_at:priorityAt}]:[];
 else if(['site_date_available_starts','site_date_available_starts_v2','site_priority_date_available_starts_v2'].includes(n)){
   calls.push({n,b});d=Array.from({length:b.p_days},(_,i)=>{
    const day=new Date(new Date(b.p_from+'T12:00:00Z').getTime()+i*86400000).toISOString().slice(0,10);
    const starts=[];for(let m=9*60;m<=16*60;m+=30){
     const t=new Date(day+'T'+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')+':00+02:00').toISOString();
     if(blockNamed&&b.p_artist==='artist'&&Date.parse(t)===Date.parse(priorityAt)&&n!=='site_priority_date_available_starts_v2')continue;
     starts.push(t);
    }return {day,status:"free",starts_at:starts}
   });
 }

 else if(n==='site_services'||n==='site_catalog_v2')d=[{id:'nail',name:'Fixture Nails',name_en:'Fixture Nails',category:'Nails',duration:60,description:'',price:20}];
 else if(n==='site_busy')d=blockNamed?[{staff_id:'artist',starts_at:priorityAt,ends_at:new Date(Date.parse(priorityAt)+3600000).toISOString()}]:[];
 else if(n==='site_book'||n==='site_book_priority'){calls.push({n,b});flexible=n==='site_book_priority'&&b.p_choice==='flexible';d=[{id:'fixture',staff_id:b.p_staff_id||'artist',staff_name:'Fixture Artist',starts_at:b.p_starts_at,ends_at:new Date(Date.parse(b.p_starts_at)+3600000).toISOString(),token:'fixture-token',assignment_flexible:flexible}];}
 else if(n==='site_lookup_assignment_preference')d=flexible;
 else if(n==='site_lookup_full')d=[{id:'fixture',starts_at:new Date(Date.now()+86400000).toISOString(),status:'confirmed',staff_id:flexible?'any':'artist',staff_name:flexible?'Any technician / Χωρίς προτίμηση':'Fixture Artist',services:'Fixture Nails',service_ids:['nail']}];
 else if(n==='calls')d=calls; else if(n==='named-block'){blockNamed=true;priorityAt=u.searchParams.get('at');d={};}
 else if(n==='disable'){enabled=false;d={};} else if(n==='enable'){enabled=true;d={};}
 res.end(JSON.stringify(d));
});server.listen(48373,'127.0.0.1');
