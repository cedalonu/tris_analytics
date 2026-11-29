/** Window sensitivity of single-method candidate sets; descriptive, past-only audit. */
export type DigitSet = number[];
export interface SetStabilitySummary { pairComparisons:number; meanOverlap:number; meanJaccard:number; exactMatchRate:number; }
export function summarizeSetStability(sets:DigitSet[]):SetStabilitySummary {
 if(sets.length<2)throw new Error("at least two sets required");
 if(sets.some(s=>s.some(d=>!Number.isInteger(d)||d<0||d>9)||new Set(s).size!==s.length))throw new Error("invalid digit set");
 let pairs=0,overlap=0,jaccard=0,exact=0;
 for(let i=0;i<sets.length;i++)for(let j=i+1;j<sets.length;j++){
  const a=new Set(sets[i]),b=new Set(sets[j]),inter=[...a].filter(x=>b.has(x)).length,union=new Set([...a,...b]).size;
  pairs++;overlap+=inter;jaccard+=union?inter/union:1;if(inter===union)exact++;
 }
 return {pairComparisons:pairs,meanOverlap:overlap/pairs,meanJaccard:jaccard/pairs,exactMatchRate:exact/pairs};
}
