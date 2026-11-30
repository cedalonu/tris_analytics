import type { ProposalKind } from "./adaptive-selection-engine";

export interface AdaptiveProposalOutcome {
  targetDrawId:number;
  position:number;
  poolSize:number;
  budget:number;
  regime:string;
  kind:ProposalKind;
  hit:boolean;
  baselineHit:boolean;
}
export interface ProposalMetaEvidence {
  kind:ProposalKind;
  observations:number;
  effectiveObservations:number;
  pairedWins:number;
  pairedLosses:number;
  shrunkAdvantage:number;
  recentAdvantage:number;
}
export interface AdaptiveProposalMetaSelection {
  beforeDrawId:number;
  position:number;
  poolSize:number;
  budget:number;
  regime:string;
  evidenceScope:"position-pool-budget-regime"|"position-pool-budget"|"position-budget"|"global-position-budget"|"no-history";
  weights:Record<ProposalKind,number>;
  evidence:ProposalMetaEvidence[];
  warnings:string[];
}
export interface MetaSelectorOptions {
  priorStrength?:number;
  halfLife?:number;
  minimumContextObservations?:number;
  explorationFloor?:number;
  maximumWeight?:number;
  /** Skip validation only for internally generated, already-validated chronological outcomes. */
  skipValidation?:boolean;
}
export const PROPOSAL_KINDS:ProposalKind[]=["adaptive","continuity","transition","equilibrium","pool-consensus"];
const uniform=()=>Object.fromEntries(PROPOSAL_KINDS.map(k=>[k,1/PROPOSAL_KINDS.length])) as Record<ProposalKind,number>;
function validateOutcome(row:AdaptiveProposalOutcome):void {
  if(!Number.isInteger(row.targetDrawId)||row.targetDrawId<1||
    !Number.isInteger(row.position)||row.position<0||row.position>4||
    !Number.isInteger(row.poolSize)||row.poolSize<1||row.poolSize>10||
    !Number.isInteger(row.budget)||row.budget<1||row.budget>10||
    !PROPOSAL_KINDS.includes(row.kind)||typeof row.regime!=="string"||!row.regime||
    typeof row.hit!=="boolean"||typeof row.baselineHit!=="boolean") throw new Error("invalid adaptive proposal outcome");
}
function capWeights(raw:Record<ProposalKind,number>,maximum:number):Record<ProposalKind,number>{
 const result={...raw},keys=PROPOSAL_KINDS;
 let free=[...keys],remaining=1;
 for(let pass=0;pass<keys.length;pass++){
  const total=free.reduce((s,k)=>s+Math.max(0,result[k]),0);
  if(total<=0){for(const k of free)result[k]=remaining/free.length;break;}
  const capped=free.filter(k=>remaining*result[k]/total>maximum);
  if(!capped.length){for(const k of free)result[k]=remaining*result[k]/total;break;}
  for(const k of capped){result[k]=maximum;remaining-=maximum;}
  free=free.filter(k=>!capped.includes(k));
 }
 const sum=keys.reduce((s,k)=>s+result[k],0);
 return Object.fromEntries(keys.map(k=>[k,result[k]/sum])) as Record<ProposalKind,number>;
}
export function selectAdaptiveProposalWeights(
 outcomes:AdaptiveProposalOutcome[],
 query:{beforeDrawId:number;position:number;poolSize:number;budget:number;regime:string},
 options:MetaSelectorOptions={}
):AdaptiveProposalMetaSelection {
 const priorStrength=options.priorStrength??30,halfLife=options.halfLife??30;
 const minimum=Math.max(1,Math.floor(options.minimumContextObservations??20));
 const exploration=options.explorationFloor??0.25,maximum=options.maximumWeight??0.4;
 if(!Number.isInteger(query.beforeDrawId)||query.beforeDrawId<1||!Number.isInteger(query.position)||query.position<0||query.position>4||
   !Number.isInteger(query.poolSize)||query.poolSize<1||query.poolSize>10||!Number.isInteger(query.budget)||query.budget<1||query.budget>10||!query.regime)
   throw new Error("invalid proposal meta-selector query");
 if(!Number.isFinite(priorStrength)||priorStrength<=0||!Number.isFinite(halfLife)||halfLife<=0||
   !Number.isInteger(minimum)||!Number.isFinite(exploration)||exploration<0||exploration>1||
   !Number.isFinite(maximum)||maximum<1/5||maximum>1)throw new Error("invalid proposal meta-selector options");
 if(!options.skipValidation){
  const seen=new Set<string>();
  for(const row of outcomes){validateOutcome(row);if(row.targetDrawId>=query.beforeDrawId)throw new Error("future or target outcome cannot influence proposal weights");
   const key=[row.targetDrawId,row.position,row.poolSize,row.budget,row.kind].join("|");
   if(seen.has(key))throw new Error("duplicate proposal outcome "+key);seen.add(key);
  }
 }
 const base=outcomes.filter(r=>r.position===query.position&&r.poolSize===query.poolSize&&r.budget===query.budget);
 const exact=base.filter(r=>r.regime===query.regime);
 let rows=exact,scope:AdaptiveProposalMetaSelection["evidenceScope"]="position-pool-budget-regime";
 const targetCount=new Set(exact.map(r=>r.targetDrawId)).size;
 if(targetCount<minimum){rows=base;scope="position-pool-budget";}
 if(new Set(rows.map(r=>r.targetDrawId)).size<minimum){rows=outcomes.filter(r=>r.position===query.position&&r.budget===query.budget);scope="position-budget";}
 if(new Set(rows.map(r=>r.targetDrawId)).size<minimum){rows=outcomes.filter(r=>r.budget===query.budget);scope="global-position-budget";}
 if(!rows.length)return {beforeDrawId:query.beforeDrawId,position:query.position,poolSize:query.poolSize,budget:query.budget,regime:query.regime,
  evidenceScope:"no-history",weights:uniform(),evidence:PROPOSAL_KINDS.map(kind=>({kind,observations:0,effectiveObservations:0,pairedWins:0,pairedLosses:0,shrunkAdvantage:0,recentAdvantage:0})),
  warnings:["Sin resultados previos comparables: se mantiene mezcla uniforme para evitar aprendizaje inventado."]};
 const latest=Math.max(...rows.map(r=>r.targetDrawId));
 const evidence=PROPOSAL_KINDS.map(kind=>{
  const sample=rows.filter(r=>r.kind===kind).sort((a,b)=>a.targetDrawId-b.targetDrawId);
  let total=0,wins=0,losses=0,recentTotal=0,recentWins=0,recentLosses=0;
  for(const row of sample){const age=latest-row.targetDrawId,weight=Math.pow(0.5,age/halfLife);total+=weight;
   if(row.hit&&!row.baselineHit)wins+=weight;else if(!row.hit&&row.baselineHit)losses+=weight;
   if(age<=halfLife){recentTotal+=weight;if(row.hit&&!row.baselineHit)recentWins+=weight;else if(!row.hit&&row.baselineHit)recentLosses+=weight;}
  }
  return {kind,observations:sample.length,effectiveObservations:total,pairedWins:sample.filter(r=>r.hit&&!r.baselineHit).length,
   pairedLosses:sample.filter(r=>!r.hit&&r.baselineHit).length,
   shrunkAdvantage:(wins-losses)/(total+priorStrength),
   recentAdvantage:(recentWins-recentLosses)/(recentTotal+priorStrength/2)};
 });
 const positive=Object.fromEntries(evidence.map(e=>[e.kind,Math.max(0,e.shrunkAdvantage)])) as Record<ProposalKind,number>;
 const positiveTotal=PROPOSAL_KINDS.reduce((s,k)=>s+positive[k],0);
 const performance=positiveTotal?Object.fromEntries(PROPOSAL_KINDS.map(k=>[k,positive[k]/positiveTotal])) as Record<ProposalKind,number>:uniform();
 const blended=Object.fromEntries(PROPOSAL_KINDS.map(k=>[k,exploration/5+(1-exploration)*performance[k]])) as Record<ProposalKind,number>;
 const weights=capWeights(blended,maximum);
 return {beforeDrawId:query.beforeDrawId,position:query.position,poolSize:query.poolSize,budget:query.budget,regime:query.regime,
  evidenceScope:scope,weights,evidence,warnings:[
   "Los pesos usan únicamente resultados anteriores al concurso objetivo y comparan cada propuesta contra el consenso de pools.",
   "El peso incluye una reserva uniforme de exploración; una racha corta no puede eliminar por completo otras variantes.",
   "El retroceso jerárquico amplía el contexto cuando hay pocos casos; el alcance exacto se informa en evidenceScope.",
   "El desempeño histórico no garantiza que la ventaja persista; los pesos son experimentales y deben validarse prospectivamente."
  ]};
}
