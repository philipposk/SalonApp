const test=require("node:test"),A=require("node:assert/strict"),fs=require("fs"),ts=require("typescript"),path=require("path");
function mod(name){
 const m={exports:{}};
 new Function("exports","require",ts.transpileModule(fs.readFileSync(path.join(__dirname,`../src/lib/${name}.ts`),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m.exports,id=>id.startsWith("./")?mod(id.slice(2)):require(id));
 return m.exports;
}
const s=mod("bookingSearch"),q=p=>({...s.EMPTY_SEARCH,...p});
const row=(id,starts_at,customer_name,customer_phone,kind="booking")=>({id,starts_at,customer_name,customer_phone,kind,staff_id:id==="a"||id==="c"||id==="d"?"foteini":"perla"});
const all=[
 row("a","2099-07-01T08:00:00Z","Μαρία Δοκιμή","6900000001"),
 row("b","2099-07-01T09:00:00Z","Δοκιμή Μαρία","+30 690 000 0002"),
 row("c","2020-01-10T09:00:00Z","Μαρία Δοκιμή","6900000001"),
 row("d","2099-06-30T21:30:00Z","Ελένη Τεστ","6900000003"), // 00:30 on 1 July in Athens
 row("e","2099-07-01T10:00:00Z","Διάλειμμα","","block"),
];
// Stands in for Supabase; the lookup matches one term as a substring or as the phone's last digits.
function client({fail,lookup}={}){
 const calls=[];
 return {calls,
  rpc:async(name,{p_query})=>{if(name==="site_booking_prices")return {data:[],error:null};calls.push(p_query);if(fail==="rpc")return {data:null,error:new Error("down")};
   const phone=/^[0-9+(). -]+$/.test(p_query);
   return {data:lookup??all.filter(r=>r.kind==="booking"&&(phone?s.phoneKey(r.customer_phone).endsWith(s.phoneKey(p_query)):s.nameKey(r.customer_name).includes(s.nameKey(p_query)))),error:null}},
  from:()=>{let rows=all;const b={select:()=>b,order:()=>b,limit:()=>b,eq:(k,v)=>{rows=rows.filter(r=>r[k]===v);return b},gte:(_,v)=>{rows=rows.filter(r=>Date.parse(r.starts_at)>=Date.parse(v));return b},lt:(_,v)=>{rows=rows.filter(r=>Date.parse(r.starts_at)<Date.parse(v));return b},in:(_,ids)=>{rows=rows.filter(r=>ids.includes(r.id));return b},
   then:(ok,no)=>Promise.resolve(fail==="table"?{data:null,error:new Error("down")}:{data:rows,error:null}).then(ok,no)};return b}};
}
const ids=async p=>(await s.searchBookings(client(),q(p))).rows.map(r=>r.id);
test("date alone uses the Athens day and leaves out time off",async()=>{
 A.deepEqual((await ids({date:"2099-07-01"})).sort(),["a","b","d"]);A.deepEqual(await ids({date:"2099-06-30"}),[]);
});
test("name alone ignores accents, capitals and word order; upcoming first, past included",async()=>{
 A.deepEqual(await ids({name:"ΜΑΡΙΑ  δοκιμη"}),["a","b","c"]);
});
test("phone alone takes the whole number, with or without +30, or its last digits",async()=>{
 A.deepEqual(await ids({phone:"+30 6900000001"}),["a","c"]);A.deepEqual(await ids({phone:"0002"}),["b"]);
});
test("filled fields must all match",async()=>{
 A.deepEqual(await ids({name:"Μαρία",phone:"6900000002"}),["b"]);
 A.deepEqual(await ids({date:"2020-01-10",name:"μαρια",phone:"6900000001"}),["c"]);
 A.deepEqual(await ids({date:"2020-01-10",name:"Ελένη"}),[]);
});
test("technician narrows a day, a name or a phone, and works alone",async()=>{
 A.deepEqual((await ids({date:"2099-07-01",staff:"foteini"})).sort(),["a","d"]);A.deepEqual(await ids({date:"2099-07-01",staff:"perla"}),["b"]);
 A.deepEqual(await ids({date:"2020-01-10",staff:"perla"}),[]);
 A.deepEqual(await ids({name:"Μαρία",staff:"perla"}),["b"]);A.deepEqual(await ids({phone:"6900000001",staff:"perla"}),[]);
 A.deepEqual(await ids({staff:"foteini"}),["d","a","c"]);A.deepEqual(await ids({staff:"perla"}),["b"]);
 await A.rejects(s.searchBookings(client({fail:"table"}),q({staff:"perla"})));
});
test("too short or impossible input is refused before any request",async()=>{
 A.equal(s.searchProblem(q({name:"Μα"})),"name");A.equal(s.searchProblem(q({name:"6900"})),"name");A.equal(s.searchProblem(q({phone:"123"})),"phone");A.equal(s.searchProblem(q({phone:"Μαρία"})),"phone");
 A.equal(s.searchProblem(q({date:"2099-02-31"})),"date");A.equal(s.searchProblem(q({date:"0020-01-01"})),"date");
 A.equal(s.hasSearch(q({name:"  "})),false);
 const c=client();await A.rejects(s.searchBookings(c,q({name:"Μα"})));await A.rejects(s.searchBookings(c,q({})));A.deepEqual(c.calls,[]);
});
test("a failed request is an error, never an empty result",async()=>{
 await A.rejects(s.searchBookings(client({fail:"rpc"}),q({name:"Μαρία"})));await A.rejects(s.searchBookings(client({fail:"table"}),q({name:"Μαρία"})));await A.rejects(s.searchBookings(client({fail:"table"}),q({date:"2099-07-01"})));
});
test("a full lookup page says there may be more",async()=>{
 A.equal((await s.searchBookings(client({lookup:Array.from({length:40},()=>all[0])}),q({name:"Μαρία"}))).limited,true);
 A.equal((await s.searchBookings(client(),q({name:"Μαρία"}))).limited,false);
});
test("amounts come from their own function, and a login that may not see them still gets the booking",async()=>{
 const b=mod("bookings"),seen=[{id:"a",price:50,discount:5}];
 A.doesNotMatch(b.BOOKING_COLUMNS,/price|discount|\*/);
 A.deepEqual(await b.withPrices({rpc:async(n,p)=>(A.equal(n,"site_booking_prices"),A.deepEqual(p.p_ids,["a","b"]),{data:seen})},[{id:"a"},{id:"b"}]),[{id:"a",price:50,discount:5},{id:"b"}]);
 A.deepEqual(await b.withPrices({rpc:async()=>({data:null,error:new Error("down")})},[{id:"a"}]),[{id:"a"}]);
});
