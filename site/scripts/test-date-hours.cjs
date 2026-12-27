const test=require("node:test"),A=require("node:assert/strict"),ts=require("typescript"),fs=require("fs"),P=require("path");
const m={exports:{}};new Function("exports","require",ts.transpileModule(fs.readFileSync(P.join(__dirname,"../src/lib/dateHours.ts"),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m.exports,require);
const {parseDateHours,dateHoursPayload,draftFromHours,validDate,isHours}=m.exports;
test("exact one-row RPC and null distinguish weekly from closed",()=>{
 A.deepEqual(parseDateHours([{mode:"weekly",hours:{open:"09:00",close:"17:00"}}]),{mode:"weekly",hours:{open:"09:00",close:"17:00"}});
 A.deepEqual(parseDateHours([{mode:"closed",hours:null}]),{mode:"closed",hours:null});
 A.deepEqual(parseDateHours([{mode:"weekly",hours:null}]),{mode:"weekly",hours:null});
 for(const v of [null,[],[{mode:"open",hours:null}],[{mode:"closed",hours:{open:"09:00",close:"21:00"}}],[{mode:"unexpected",hours:null}],[{mode:"open",hours:{open:"21:00",close:"09:00"}}],[{mode:"weekly",hours:null},{mode:"weekly",hours:null}]])A.equal(parseDateHours(v),null);
});
test("date and strict time checking; only selected staff/date writes",()=>{
 A.equal(validDate("2027-01-13"),true);A.equal(validDate("2027-02-29"),false);A.equal(validDate("2028-02-29"),true);A.equal(validDate("2027-1-3"),false);A.equal(isHours({open:"9:00",close:"21:00"}),false);
 A.deepEqual(dateHoursPayload("fixture","2027-01-13",{mode:"open",open:"09:00",close:"21:00"}),{p_staff:"fixture",p_day:"2027-01-13",p_mode:"open",p_open:"09:00",p_close:"21:00"});
 A.equal(dateHoursPayload("fixture","2027-01-13",{mode:"open",open:"21:00",close:"09:00"}),null);
 for(const mode of ["closed","weekly"])A.deepEqual(dateHoursPayload("fixture","2027-01-13",{mode,open:"09:00",close:"21:00"}),{p_staff:"fixture",p_day:"2027-01-13",p_mode:mode,p_open:null,p_close:null});
});
test("weekly loaded times and explicit local defaults remain draft only",()=>{
 A.deepEqual(draftFromHours({mode:"weekly",hours:{open:"12:00",close:"17:00"}}),{mode:"weekly",open:"12:00",close:"17:00"});
 A.deepEqual(draftFromHours({mode:"closed",hours:null},{open:"09:00",close:"21:00"}),{mode:"closed",open:"09:00",close:"21:00"});
});
