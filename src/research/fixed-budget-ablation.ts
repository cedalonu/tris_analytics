/** Fixed-budget rank-aggregation ablation for Pools 2, 3 and 6.
 * Strict walk-forward: each target is scored from its preceding history only.
 * Exploratory descriptive audit; it never mutates production pools or forecasts.
 */
import {buildResearchPools,type Digit,type ResearchPoolMethod} from "../research-core";
export const ABLATION_METHODS:ResearchPoolMethod[]=["long-absence","short-absence","balanced-80-20"];
export const ABLATION_SUBSETS:ResearchPoolMethod[][]=[
 ["long-absence"],["short-absence"],["balanced-80-20"],
 ["long-absence","short-absence"],["long-absence","balanced-80-20"],
 ["short-absence","balanced-80-20"],["long-absence","short-absence","balanced-80-20"]
];
const DIGITS:Digit[]=[0,1,2,3,4,5,6,7,8,9];
export function aggregateMethodRanks(rankings:Digit[][],budget:number):Digit[]{
 if(!Number.isInteger(budget)||budget<1||budget>10)throw new Error("budget must be an integer from 1 to 10");
 if(!rankings.length||rankings.some(r=>r.length!==10||new Set(r).size!==10||r.some(d=>!DIGITS.includes(d))))throw new Error("each ranking must be a permutation of digits 0-9");
 const score=Array(10).fill(0);
 for(const ranking of rankings)ranking.forEach((digit,rank)=>score[digit]+=10-rank);
 return DIGITS.slice().sort((a,b)=>score[b]-score[a]||a-b).slice(0,budget);
}
export interface AblationRow {
 position:number;phase:string;subset:string[];budget:number;window:number;tested:number;hits:number;hitRate:number;
 frequencyHits:number;frequencyRate:number;deltaVsFrequency:number;
}
export function runFixedBudgetAblation(digits:Digit[],position:number,phaseRanges:Array<{phase:string;start:number;end:number}>,budgets:number[],windows:number[]):AblationRow[]{
 if(!Number.isInteger(position)||position<0||position>4)throw new Error("position must be 0..4");
 if(digits.some(d=>!DIGITS.includes(d)))throw new Error("invalid digit history");
 const rows:AblationRow[]=[];
 for(const phase of phaseRanges){
  if(phase.start<1||phase.end>digits.length||phase.start>=phase.end)throw new Error("invalid phase range");
  for(const window of windows)for(const budget of budgets){
   if(!Number.isInteger(window)||window<2||!Number.isInteger(budget)||budget<1||budget>10)throw new Error("invalid window or budget");
   const counts=new Map(ABLATION_SUBSETS.map(s=>[s.join("|"),{hits:0}]));
   let frequencyHits=0;
   for(let i=phase.start;i<phase.end;i++){
    const history=digits.slice(Math.max(0,i-2*window),i),target=digits[i];
    const rankings=buildResearchPools(history,ABLATION_METHODS,10,window);
    const frequency=history.slice(-window);
    const freqCounts=Array(10).fill(0);for(const d of frequency)freqCounts[d]++;
    const freqRank=DIGITS.slice().sort((a,b)=>freqCounts[b]-freqCounts[a]||a-b);
    if(freqRank.slice(0,budget).includes(target))frequencyHits++;
    for(const subset of ABLATION_SUBSETS){
     const pool=aggregateMethodRanks(subset.map(m=>rankings[m]!),budget);
     if(pool.includes(target))counts.get(subset.join("|"))!.hits++;
    }
   }
   const tested=phase.end-phase.start,frequencyRate=frequencyHits/tested;
   for(const subset of ABLATION_SUBSETS){const hits=counts.get(subset.join("|"))!.hits,hitRate=hits/tested;
    rows.push({position,phase:phase.phase,subset,budget,window,tested,hits,hitRate,frequencyHits,frequencyRate,deltaVsFrequency:hitRate-frequencyRate});
   }
  }
 }
 return rows;
}
