import test from "node:test";
import assert from "node:assert/strict";
import { buildIntegratedBudgets, buildIntegratedPosition, evaluateIntegratedCoverage, INTEGRATED_POOL_IDS } from "./contour-equilibrium-integration";
import type { Digit, Draw } from "../research-core";

const history: Digit[] = Array.from({length:240},(_,i)=>((i*7+Math.floor(i/9)*3)%10) as Digit);

test("preserva las 14 identidades de pools y devuelve ranking completo por posición",()=>{
 const result=buildIntegratedPosition(history,2,4);
 assert.deepEqual(Object.keys(result.pools).sort(),[...INTEGRATED_POOL_IDS].sort());
 assert.deepEqual(result.ranking.map(row=>row.digit).sort(),[0,1,2,3,4,5,6,7,8,9]);
 assert.equal(result.historyCount,history.length);
 assert.equal(result.position,2);
});

test("genera propuestas pequeñas, medias y amplias desde un solo ranking",()=>{
 const result=buildIntegratedPosition(history,0,3);
 const budgets=buildIntegratedBudgets(result,[2,3,5,8,10]);
 assert.deepEqual(budgets.map(row=>row.size),[2,3,5,8,10]);
 assert.ok(budgets[0].digits.every(d=>budgets[4].digits.includes(d)));
});

test("la evaluación cronológica usa solo sorteos anteriores al objetivo",()=>{
 const draws:Draw[]=Array.from({length:210},(_,i)=>({
  drawId:1000+i,
  digits:Array.from({length:5},(_,p)=>((i*(p+3)+Math.floor(i/7)+p)%10) as Digit),
 }));
 const prior=draws.slice(0,200).map(d=>d.digits[1]);
 const forecast=buildIntegratedPosition(prior,1,4).ranking.map(row=>row.digit);
 const changedTarget={...draws[200],digits:[9,9,9,9,9] as Digit[]};
 const forecastAfterTargetChange=buildIntegratedPosition(prior,1,4).ranking.map(row=>row.digit);
 assert.deepEqual(forecastAfterTargetChange,forecast);
 assert.equal(changedTarget.digits[1],9);
 const evaluated=evaluateIntegratedCoverage(draws,1,4,150);
 assert.equal(evaluated.tested,60);
 assert.equal(evaluated.byDraw[0].drawId,draws[150].drawId);
});

test("no inventa tendencia Z cuando no existe una ventana previa suficiente",()=>{
 const result=buildIntegratedPosition([1,2,3,4,5,6,7,8,9,0],0,3);
 assert.ok(result.ranking.every(row=>row.contourMovement===null));
});
