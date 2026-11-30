/** Tie-aware fixed-budget audit: never resolve a Borda cutoff tie by digit order. */
import {buildResearchPools,type Digit,type ResearchPoolMethod} from "../research-core";
export const TIE_AUDIT_METHODS:ResearchPoolMethod[]=["long-absence","short-absence","balanced-80-20"];
export const TIE_AUDIT_SUBSETS:ResearchPoolMethod[][]=[
 ["long-absence"],["short-absence"],["balanced-80-20"],
 ["long-absence","short-absence"],["long-absence","balanced-80-20"],
 ["short-absence","balanced-80-20"],["long-absence","short-absence","balanced-80-20"]
];
const DIGITS:Digit[]=[0,1,2,3,4,5,6,7,8,9];
export function scoreRanks(rankings:Digit[][]):number[]{
 if(!rankings.length||rankings.some(r=>r.length!==10||new Set(r).size!==10||r.some(d=>!DIGITS.includes(d))))throw new Error("rankings must be permutations of digits 0-9");
 const scores=Array(10).fill(0);
 for(const ranking of rankings)ranking.forEach((digit,rank)=>scores[digit]+=10-rank);
 return scores;
}
export function tieAwareInclusion(scores:number[],target:Digit,budget:number):{probability:number;ambiguous:boolean;tieSize:number;slots:number}{
 if(scores.length!==10||!Number.isInteger(budget)||budget<1||budget>10)throw new Error("invalid scores or budget");
 const ordered=[...scores].sort((a,b)=>b-a),cutoff=ordered[budget-1];
 const above=scores.filter(s=>s>cutoff).length,tied=scores.filter(s=>s===cutoff).length,slots=budget-above;
 const targetScore=scores[target];
 return {probability:targetScore>cutoff?1:targetScore<cutoff?0:slots/tied,ambiguous:tied>slots,tieSize:tied,slots};
}
export interface TieAwareAblationRow{
 position:number;phase:string;subset:string[];budget:number;window:number;tested:number;
 expectedHits:number;expectedHitRate:number;frequencyExpectedHits:number;frequencyExpectedRate:number;
 deltaVsFrequency:number;ambiguousTargets:number;ambiguousRate:number;meanCutoffTieSize:number;
 deterministicHits:number;deterministicHitRate:number;
}
export function runTieAwareFixedBudgetAblation(
 digits:Digit[],position:number,phases:Array<{phase:string;start:number;end:number}>,budgets:number[],windows:number[]
):TieAwareAblationRow[]{
 if(!Number.isInteger(position)||position<0||position>4)throw new Error("position must be 0..4");
 if(digits.some(d=>!DIGITS.includes(d)))throw new Error("invalid digit history");
 const rows:TieAwareAblationRow[]=[];
 for(const phase of phases)for(const window of windows)for(const budget of budgets){
  if(!Number.isInteger(window)||window<2||!Number.isInteger(budget)||budget<1||budget>10)throw new Error("invalid window or budget");
  const acc=TIE_AUDIT_SUBSETS.map(subset=>({subset,expected:0,ambiguous:0,tieSize:0,deterministic:0}));
  let frequencyExpected=0;
  for(let i=phase.start;i<phase.end;i++){
   const history=digits.slice(Math.max(0,i-2*window),i),target=digits[i];
   const rankings=buildResearchPools(history,TIE_AUDIT_METHODS,10,window);
   const frequency=history.slice(-window),freqScores=Array(10).fill(0);
   for(const d of frequency)freqScores[d]++;
   frequencyExpected+=tieAwareInclusion(freqScores,target,budget).probability;
   TIE_AUDIT_SUBSETS.forEach((subset,index)=>{
    const scores=scoreRanks(subset.map(m=>rankings[m]!));
    const result=tieAwareInclusion(scores,target,budget),a=acc[index];
    a.expected+=result.probability;a.ambiguous+=Number(result.ambiguous);a.tieSize+=result.tieSize;
    const selected=DIGITS.slice().sort((x,y)=>scores[y]-scores[x]||x-y).slice(0,budget);
    a.deterministic+=Number(selected.includes(target));
   });
  }
  const tested=phase.end-phase.start,frequencyRate=frequencyExpected/tested;
  for(const a of acc)rows.push({position,phase:phase.phase,subset:a.subset,budget,window,tested,
   expectedHits:a.expected,expectedHitRate:a.expected/tested,frequencyExpectedHits:frequencyExpected,
   frequencyExpectedRate:frequencyRate,deltaVsFrequency:a.expected/tested-frequencyRate,
   ambiguousTargets:a.ambiguous,ambiguousRate:a.ambiguous/tested,meanCutoffTieSize:a.tieSize/tested,
   deterministicHits:a.deterministic,deterministicHitRate:a.deterministic/tested});
 }
 return rows;
}
