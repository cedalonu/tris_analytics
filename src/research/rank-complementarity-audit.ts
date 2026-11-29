/** Diagnostics for rank complementarity and Borda aggregation. */
import {buildResearchPools,type Digit,type ResearchPoolMethod} from "../research-core";
import {aggregateMethodRanks,ABLATION_METHODS} from "./fixed-budget-ablation";

const DIGITS:Digit[]=[0,1,2,3,4,5,6,7,8,9];
const key=(a:ResearchPoolMethod[])=>a.join("|");
function rankVector(ranking:Digit[]):number[]{const r=Array(10).fill(0);ranking.forEach((d,i)=>r[d]=i);return r;}
export function spearmanRankCorrelation(a:Digit[],b:Digit[]):number{
 if(a.length!==10||b.length!==10||new Set(a).size!==10||new Set(b).size!==10)throw new Error("rankings must be permutations of 0-9");
 const x=rankVector(a),y=rankVector(b),mx=4.5,my=4.5;
 let cov=0,vx=0,vy=0;for(let i=0;i<10;i++){cov+=(x[i]-mx)*(y[i]-my);vx+=(x[i]-mx)**2;vy+=(y[i]-my)**2;}
 return cov/Math.sqrt(vx*vy);
}
export interface ComplementarityRow {
 position:number;phase:string;budget:number;window:number;tested:number;
 p2p3Hits:number;pool6Hits:number;combinedHits:number;
 combinedEqualsPool6:number;combinedEqualsP2P3:number;
 pool6ChangedP2P3:number;pool6AddedDigits:number;pool6RemovedDigits:number;
 meanCorrP2P3:number;meanCorrP2P6:number;meanCorrP3P6:number;
 meanP2ContributionSelected:number;meanP3ContributionSelected:number;meanP6ContributionSelected:number;
}
export function runRankComplementarityAudit(digits:Digit[],position:number,phases:Array<{phase:string;start:number;end:number}>,budgets:number[],windows:number[]):ComplementarityRow[]{
 if(!Number.isInteger(position)||position<0||position>4)throw new Error("position must be 0..4");
 const rows:ComplementarityRow[]=[];
 for(const phase of phases)for(const window of windows)for(const budget of budgets){
  let p2p3Hits=0,pool6Hits=0,combinedHits=0,equals6=0,equals23=0,changed=0,added=0,removed=0;
  let corr23=0,corr26=0,corr36=0,contrib2=0,contrib3=0,contrib6=0;
  for(let i=phase.start;i<phase.end;i++){
   const history=digits.slice(Math.max(0,i-2*window),i),target=digits[i];
   const rankings=buildResearchPools(history,ABLATION_METHODS,10,window);
   const r2=rankings["long-absence"]!,r3=rankings["short-absence"]!,r6=rankings["balanced-80-20"]!;
   const pool23=aggregateMethodRanks([r2,r3],budget);
   const pool6=aggregateMethodRanks([r6],budget);
   const combined=aggregateMethodRanks([r2,r3,r6],budget);
   const set23=new Set(pool23),set6=new Set(pool6),setCombined=new Set(combined);
   if(set23.has(target))p2p3Hits++;if(set6.has(target))pool6Hits++;if(setCombined.has(target))combinedHits++;
   if(combined.every(d=>set6.has(d)))equals6++;
   if(combined.every(d=>set23.has(d)))equals23++;
   const add=combined.filter(d=>!set23.has(d)).length,remove=pool23.filter(d=>!setCombined.has(d)).length;
   if(add||remove)changed++;added+=add;removed+=remove;
   corr23+=spearmanRankCorrelation(r2,r3);corr26+=spearmanRankCorrelation(r2,r6);corr36+=spearmanRankCorrelation(r3,r6);
   const selectedScore=(r:Digit[],selected:Set<Digit>)=>{const ranks=rankVector(r);return [...selected].reduce((s,d)=>s+(10-ranks[d]),0);};
   contrib2+=selectedScore(r2,setCombined);contrib3+=selectedScore(r3,setCombined);contrib6+=selectedScore(r6,setCombined);
  }
  const tested=phase.end-phase.start;
  rows.push({position,phase:phase.phase,budget,window,tested,p2p3Hits,pool6Hits,combinedHits,
   combinedEqualsPool6:equals6,combinedEqualsP2P3:equals23,pool6ChangedP2P3:changed,pool6AddedDigits:added,pool6RemovedDigits:removed,
   meanCorrP2P3:corr23/tested,meanCorrP2P6:corr26/tested,meanCorrP3P6:corr36/tested,
   meanP2ContributionSelected:contrib2/tested,meanP3ContributionSelected:contrib3/tested,meanP6ContributionSelected:contrib6/tested});
 }
 return rows;
}
export const COMPLEMENTARITY_METHODS=ABLATION_METHODS;
export const COMPLEMENTARITY_DIGITS=DIGITS;
