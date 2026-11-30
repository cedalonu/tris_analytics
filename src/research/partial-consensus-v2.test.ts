import test from "node:test";
import assert from "node:assert/strict";
import { rankPartialConsensus, rankContourAblations } from "./partial-consensus-v2";
import { INTEGRATED_POOL_IDS, type IntegratedPosition } from "./contour-equilibrium-integration";
import type { Digit } from "../research-core";

test("partial pool consensus ranks by vote count without requiring unanimity",()=>{
 const pools=Object.fromEntries(INTEGRATED_POOL_IDS.map((id,i)=>[id,(i<5?[3,7,1]:i<9?[7,1,2]:[1,2,4]) as Digit[]])) as IntegratedPosition["pools"];
 const ranked=rankPartialConsensus(pools,1);
 assert.equal(ranked[0].digit,1);
 assert.equal(ranked[0].votes,14);
 assert.ok(ranked.some(r=>r.digit===3&&r.votes===5));
 assert.ok(ranked.some(r=>r.digit===7&&r.votes===9));
 const quorum=rankPartialConsensus(pools,10);
 assert.ok(quorum.findIndex(r=>r.digit===1)<quorum.findIndex(r=>r.digit===3));
});

test("contour ablations return independent, complete rankings",()=>{
 const rows=Array.from({length:10},(_,i)=>({digit:i as Digit,poolVotes:i,poolSupport:i/14,contourLevel:i/10,contourMovement:(9-i)/10,contourDirection:(i-5)/5,equilibriumBias:i-5,equilibriumStability:i/10,equilibriumConvergence:(9-i)/10,compositeScore:i/10}));
 const rankings=rankContourAblations(rows);
 assert.deepEqual(Object.keys(rankings).sort(),["z-level","z-movement-absolute","z-direction-signed","z-direction-absolute","z-level+movement","equilibrium-only","pool+z","full-v1"].sort());
 for(const ranking of Object.values(rankings)){
  assert.equal(ranking.length,10);
  assert.equal(new Set(ranking.map(r=>r.digit)).size,10);
 }
});
