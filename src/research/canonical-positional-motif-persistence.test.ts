import test from "node:test";
import assert from "node:assert/strict";
import {analyzeCanonicalPositionalMotifPersistence} from "./canonical-positional-motif-persistence";
import type {Draw,Digit} from "../research-core";
const sample=(n:number):Draw[]=>Array.from({length:n},(_,i)=>({drawId:i+1,date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),digits:[i%10,(i%10),((i*3)%10),((i*7)%10),((i*9)%10)] as Digit[]}));
test("empirical positional motif engine creates overlapping windows and triad topology counts",()=>{const r=analyzeCanonicalPositionalMotifPersistence(sample(250),{windowDraws:100,stepDraws:50,permutations:99,seed:1});assert.equal(r.windows.length,4);assert.equal(r.windows[0].nodes,5);assert.equal(r.windows[0].motifs.length,10);assert.equal(Object.values(r.windows[0].counts).reduce((a,b)=>a+b,0),10);assert.equal(r.summary.trackedTriads,10);assert.equal(r.source.drawCount,250);});
test("empirical positional motif output is deterministic for a fixed seed",()=>{const a=analyzeCanonicalPositionalMotifPersistence(sample(150),{windowDraws:100,stepDraws:50,permutations:99,seed:99}),b=analyzeCanonicalPositionalMotifPersistence(sample(150),{windowDraws:100,stepDraws:50,permutations:99,seed:99});assert.deepEqual(a.summary,b.summary);assert.deepEqual(a.windows.map(w=>w.counts),b.windows.map(w=>w.counts));assert.deepEqual(a.windowEdges,b.windowEdges);});
test("blocks analysis on draw-ID gaps",()=>{const rows=sample(100);rows[70].drawId=72;assert.throws(()=>analyzeCanonicalPositionalMotifPersistence(rows,{windowDraws:100,permutations:99}),/salto/);});
test("requires minimum history size",()=>{assert.throws(()=>analyzeCanonicalPositionalMotifPersistence(sample(99),{windowDraws:100,permutations:99}),/al menos/);});
