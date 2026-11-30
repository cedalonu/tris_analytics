import { INTEGRATED_POOL_IDS, type IntegratedPosition, type SignalBreakdown } from "./contour-equilibrium-integration";
import type { Digit } from "../research-core";

export type RankedDigit = { digit: Digit; score: number; votes?: number };
const DIGITS: Digit[] = [0,1,2,3,4,5,6,7,8,9];
const percentile = (values:number[]) => {
  const sorted=[...values].sort((a,b)=>a-b);
  return values.map(v=>sorted.length<2?0.5:sorted.filter(x=>x<v).length/(sorted.length-1));
};
const rank = (scores:number[]): RankedDigit[] => DIGITS.map((digit,i)=>({digit,score:scores[i]}))
  .sort((a,b)=>b.score-a.score||a.digit-b.digit);

/** Vote-count ranking is deliberately partial: a digit need not appear in all 14 pools. */
export function rankPartialConsensus(pools:IntegratedPosition["pools"], minVotes=1, excludedPool?:string): RankedDigit[] {
  const active=INTEGRATED_POOL_IDS.filter(id=>id!==excludedPool);
  const votes=DIGITS.map(d=>active.filter(id=>pools[id].includes(d)).length);
  const normalized=percentile(votes);
  return DIGITS.map((digit,i)=>({digit,votes:votes[i],score:(votes[i]>=minVotes?1:0)+normalized[i]*0.001}))
    .sort((a,b)=>b.score-a.score||b.votes!-a.votes!||a.digit-b.digit);
}

/** Separate ablations prevent contour signals from being hidden inside a composite. */
export function rankContourAblations(rows:SignalBreakdown[]):Record<string,RankedDigit[]> {
  const byDigit=new Map(rows.map(r=>[r.digit,r]));
  const values=(fn:(r:SignalBreakdown)=>number)=>DIGITS.map(d=>fn(byDigit.get(d)!));
  const p=(fn:(r:SignalBreakdown)=>number)=>percentile(values(fn));
  const pool=p(r=>r.poolSupport);
  const zLevel=p(r=>r.contourLevel??0);
  const zAbsMove=p(r=>r.contourMovement??0);
  const zSigned=p(r=>r.contourDirection??0);
  const zAbsDirection=p(r=>Math.abs(r.contourDirection??0));
  const stability=p(r=>r.equilibriumStability);
  const convergence=p(r=>r.equilibriumConvergence);
  const bias=p(r=>1/(1+Math.abs(r.equilibriumBias)));
  const blend=(parts:number[][],weights:number[])=>rank(DIGITS.map((_,i)=>parts.reduce((s,part,j)=>s+part[i]*weights[j],0)));
  return {
    "z-level":rank(zLevel),
    "z-movement-absolute":rank(zAbsMove),
    "z-direction-signed":rank(zSigned),
    "z-direction-absolute":rank(zAbsDirection),
    "z-level+movement":blend([zLevel,zAbsMove],[0.5,0.5]),
    "equilibrium-only":blend([stability,convergence,bias],[1/3,1/3,1/3]),
    "pool+z":blend([pool,zLevel,zAbsMove],[0.5,0.25,0.25]),
    "full-v1":rank(values(r=>r.compositeScore)),
  };
}

/** One strategy set per target; includes quorum variants and leave-one-pool-out audits. */
export function buildV2AblationRankings(position:IntegratedPosition) {
  const out:Record<string,RankedDigit[]>={"pool-vote-partial":rankPartialConsensus(position.pools,1)};
  for(const q of [2,4,7,10]) out["quorum-"+q]=rankPartialConsensus(position.pools,q);
  Object.assign(out,rankContourAblations(position.ranking));
  for(const id of INTEGRATED_POOL_IDS) out["leave-out-"+id]=rankPartialConsensus(position.pools,1,id);
  return out;
}
