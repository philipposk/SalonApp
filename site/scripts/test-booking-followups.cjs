const test=require("node:test"),A=require("node:assert/strict"),fs=require("fs"),ts=require("typescript"),path=require("path");
const m={exports:{}};
new Function("exports","require",ts.transpileModule(fs.readFileSync(path.join(__dirname,"../src/lib/bookingFollowups.ts"),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m.exports,require);
const f=m.exports;
test("unassigned and notes-only rows are not outstanding tags",()=>{
 A.equal(f.matchesFollowup(undefined,"open"),false);
 const x={...f.emptyFollowup("fixture"),note:"Internal only"};
 A.equal(f.matchesFollowup(x,"open"),false);A.equal(f.matchesFollowup(x,"all"),true);
});
test("multiple active tags and resolved filter are distinct from booking status",()=>{
 const x={...f.emptyFollowup("fixture"),tags:["confirmation","call"]};
 A.equal(f.matchesFollowup(x,"open"),true);A.equal(f.matchesFollowup(x,"call"),true);A.equal(f.matchesFollowup(x,"reschedule"),false);
 x.resolved=true;A.equal(f.matchesFollowup(x,"open"),false);A.equal(f.matchesFollowup(x,"resolved"),true);A.equal(f.matchesFollowup(x,"call"),false);
});
test("only explicit prefix is suggested; no ambiguous literal/client notes become tags",()=>{
 for(const [text,tag] of [["ΕΚΚΡΕΜΕΊ ΕΠΙΒΕΒΑΊΩΣΗ: τηλέφωνο","confirmation"],["Χρειάζεται αλλαγή — πρώτα ενημέρωση","reschedule"],["Να επικοινωνήσουμε: αύριο","call"],["Please call: tomorrow","call"]]) A.equal(f.followupSuggestion(text),tag);
 A.equal(f.followupSuggestion("Γαλλικό, να επικοινωνήσουμε: αύριο"),null);A.equal(f.followupSuggestion("Please call me if late"),null);
});
test("invalid private response shapes rejected",()=>{
 const x=f.emptyFollowup("fixture");A.equal(f.isFollowup(x),true);A.equal(f.isFollowup({...x,tags:["unknown"]}),false);A.equal(f.isFollowup({...x,revision:"x"}),false);
});
