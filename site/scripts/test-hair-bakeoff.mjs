import assert from "node:assert/strict";
import { test } from "node:test";
import { judge } from "./hair-bakeoff.mjs";
const refs = { likeness:3, framing:3, cut:2, hairline:3, texture:3 };
function pair(n, override={}) {return { caseId:`S${n}`, subjectId:`P${n%6}`, track:"still", scenario:["bob","pixie","waves"][n%3], captureClass:n%2 ? "frontal" : "three-quarter", reviews:["one","two"].map(reviewer=>({ reviewer, reference:refs, candidate:{ ...refs, cut:4, ...override } })) };}
test("twelve diverse paired blind reviews can pass with zero critical regressions",()=>{
 const s=judge(Array.from({length:12},(_,i)=>pair(i))).still;
 assert.equal(s.cases,12);
 assert.equal(s.verdict,"pilot gate passed; superiority unproven");
});
test("an identity regression fails despite winning most pairs",()=>{
 const cases=Array.from({length:12},(_,i)=>pair(i,i===8?{likeness:2}:{}));
 const s=judge(cases).still;
 assert.equal(s.criticalRegressions,1);
 assert.equal(s.verdict,"quality gate not met");
});
test("insufficient sample, invalid cells, repeated cases and duplicate reviewers cannot pass",()=>{
 assert.equal(judge([pair(0),pair(1)]).still.verdict,"insufficient paired coverage");
 assert.throws(()=>judge([pair(1,{cut:5})]));
 assert.throws(()=>judge([pair(1),pair(1)]));
 const p=pair(3);p.reviews[1]={...p.reviews[0]};assert.throws(()=>judge([p]));
});
test("live geometry cannot be scored using the still-photo rubric",()=>{
 assert.throws(()=>judge([{...pair(1),track:"liveCut"}]));
});

test("a scoped win needs statistical evidence across separate subjects",()=>{
 const items=Array.from({length:24},(_,i)=>({...pair(i,i>=18?{cut:2}:{}),subjectId:`unique${i}`}));
 const first=judge(items).still;
 assert.equal(first.subjectWins,18);
 assert.ok(first.wilsonLower95>0.5);
 assert.equal(first.supportsSuperiority,true);
 items[17]={...pair(17,{cut:2}),subjectId:"unique17"};
 items[16]={...pair(16,{cut:2}),subjectId:"unique16"};
 assert.equal(judge(items).still.supportsSuperiority,false);
});
