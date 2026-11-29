/** Context-conditioned selector audit. Selector choices are learned from discovery only and evaluated on untouched chronological phases. Descriptive digit inclusion, not prize/EV prediction. */
export type PoolId=string;
export interface ContextPoolObservation { context:string; pool:PoolId; candidates:number[]; target:number; drawId:number; }
export interface ContextPoolRate { context:string; pool:PoolId; tested:number; hits:number; hitRate:number; }
export interface ContextSelectorRule { context:string; selectedPool:PoolId; discoveryTested:number; discoveryHits:number; discoveryRate:number; fallback:boolean; }
export interface ContextSelectorEvaluation { phase:string; tested:number; hits:number; hitRate:number; baselinePool:string; baselineHits:number; baselineRate:number; deltaVsBaseline:number; coverage:number; }
function validate(rows:ContextPoolObservation[]):void {
 if(!rows.length) throw new Error("observations must not be empty");
 const seen=new Set<string>();
 const candidateBudget=rows[0]?.candidates.length;
 for(const r of rows) {
  if(!r.context||!r.pool||!Number.isInteger(r.drawId)||!Number.isInteger(r.target)||r.target<0||r.target>9||!r.candidates.length||r.candidates.length>10||r.candidates.length!==candidateBudget||r.candidates.some(d=>!Number.isInteger(d)||d<0||d>9)||new Set(r.candidates).size!==r.candidates.length) throw new Error("invalid context-pool observation");
  const key=JSON.stringify([r.context,r.pool,r.drawId]);
  if(seen.has(key)) throw new Error("duplicate context-pool-draw observation");
  seen.add(key);
 }
}
export function summarizeContextPoolRates(rows:ContextPoolObservation[]):ContextPoolRate[] {
 validate(rows); const map=new Map<string,{tested:number;hits:number}>();
 for(const r of rows){const key=JSON.stringify([r.context,r.pool]);const v=map.get(key)??{tested:0,hits:0};v.tested++;if(r.candidates.includes(r.target))v.hits++;map.set(key,v);}
 return [...map.entries()].map(([key,v])=>{const [context,pool]=JSON.parse(key) as [string,string];return{context,pool,...v,hitRate:v.hits/v.tested};}).sort((a,b)=>a.context.localeCompare(b.context)||a.pool.localeCompare(b.pool));
}
/** Discovery-only pool choice per context; ties use lexical pool ID for reproducibility. */
export function learnContextSelector(discovery:ContextPoolObservation[],minimumSupport=20,fallbackPool="frequency"):ContextSelectorRule[] {
 if(!Number.isInteger(minimumSupport)||minimumSupport<1)throw new Error("minimumSupport must be a positive integer");
 const rates=summarizeContextPoolRates(discovery), contexts=[...new Set(discovery.map(x=>x.context))].sort();
 return contexts.map(context=>{const eligible=rates.filter(r=>r.context===context&&r.tested>=minimumSupport).sort((a,b)=>b.hitRate-a.hitRate||a.pool.localeCompare(b.pool));const best=eligible[0];return{context,selectedPool:best?.pool??fallbackPool,discoveryTested:best?.tested??0,discoveryHits:best?.hits??0,discoveryRate:best?.hitRate??0,fallback:!best};});
}
export function evaluateContextSelector(rows:ContextPoolObservation[],rules:ContextSelectorRule[],baselinePool:string,phase:string,fallbackPool=baselinePool):ContextSelectorEvaluation {
 validate(rows);const byContext=new Map(rules.map(r=>[r.context,r.selectedPool]));let baseHits=0;
 for(const row of rows){if(row.pool===baselinePool&&row.candidates.includes(row.target))baseHits++;}
 const baselineRows=rows.filter(r=>r.pool===baselinePool); const n=baselineRows.length;

 // Evaluation expects one record per draw-context-pool; pool records are parallel, so normalize by baseline rows.
 const selectorRows=baselineRows.map(base=>{
  const choice=byContext.get(base.context)??fallbackPool;
  return rows.find(x=>x.context===base.context&&x.drawId===base.drawId&&x.pool===choice);
 }).filter((x):x is ContextPoolObservation=>!!x);
 const selectorHits=selectorRows.filter(r=>r.candidates.includes(r.target)).length;
 if(selectorRows.length!==baselineRows.length) throw new Error("selector candidate records missing for baseline draw/context coverage");
 return{phase,tested:n,hits:selectorHits,hitRate:n?selectorHits/n:0,baselinePool,baselineHits:baseHits,baselineRate:n?baseHits/n:0,deltaVsBaseline:n?(selectorHits-baseHits)/n:0,coverage:n?selectorRows.length/n:0};
}
