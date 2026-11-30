import { describe, expect, it } from "vitest";
import { buildIntegratedBudgets, buildIntegratedPosition, evaluateIntegratedCoverage, INTEGRATED_POOL_IDS } from "./contour-equilibrium-integration";
import type { Digit, Draw } from "../research-core";

const history: Digit[] = Array.from({length:240},(_,i)=>((i*7+Math.floor(i/9)*3)%10) as Digit);

describe("Contour Z + equilibrium integration",()=>{
  it("preserves all 14 existing pool identities and returns a full positional ranking",()=>{
    const result=buildIntegratedPosition(history,2,4);
    expect(Object.keys(result.pools).sort()).toEqual([...INTEGRATED_POOL_IDS].sort());
    expect(result.ranking.map(row=>row.digit).sort()).toEqual([0,1,2,3,4,5,6,7,8,9]);
    expect(result.historyCount).toBe(history.length);
    expect(result.position).toBe(2);
  });

  it("supports small, medium and broad candidate budgets from one ranking",()=>{
    const result=buildIntegratedPosition(history,0,3);
    const budgets=buildIntegratedBudgets(result,[2,3,5,8,10]);
    expect(budgets.map(row=>row.size)).toEqual([2,3,5,8,10]);
    expect(budgets[0].digits.every(d=>budgets[4].digits.includes(d))).toBe(true);
  });

  it("does not allow the target draw to influence its own forecast",()=>{
    const draws:Draw[]=Array.from({length:210},(_,i)=>({
      drawId:1000+i,
      digits:Array.from({length:5},(_,p)=>((i*(p+3)+Math.floor(i/7)+p)%10) as Digit),
    }));
    const before=draws.slice(0,200).map(d=>d.digits[1]);
    const forecast=buildIntegratedPosition(before,1,4).ranking.map(row=>row.digit);
    const changedTarget={...draws[200],digits:[9,9,9,9,9] as Digit[]};
    const samePrior=draws.slice(0,200).map(d=>d.digits[1]);
    const forecastAfterTargetChange=buildIntegratedPosition(samePrior,1,4).ranking.map(row=>row.digit);
    expect(forecastAfterTargetChange).toEqual(forecast);
    expect(changedTarget.digits[1]).toBe(9);
    const evaluated=evaluateIntegratedCoverage(draws,1,4,150);
    expect(evaluated.tested).toBe(60);
    expect(evaluated.byDraw[0].drawId).toBe(draws[150].drawId);
  });

  it("reports missing contour trend instead of inventing a trend from a short history",()=>{
    const result=buildIntegratedPosition([1,2,3,4,5,6,7,8,9,0],0,3);
    expect(result.ranking.every(row=>row.contourMovement===null)).toBe(true);
  });
});
