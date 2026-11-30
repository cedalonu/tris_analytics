import { buildIntegratedPosition, type IntegratedPosition, type SignalBreakdown } from "./contour-equilibrium-integration";
import type { Digit, Pos } from "../research-core";
import {selectAdaptiveProposalWeights,type AdaptiveProposalOutcome,type AdaptiveProposalMetaSelection,PROPOSAL_KINDS,type MetaSelectorOptions} from "./adaptive-proposal-meta-selector";

export type BehaviorRegime = "concentration" | "dispersion" | "transition" | "mixed";
export type ProposalKind = "adaptive" | "continuity" | "transition" | "equilibrium" | "pool-consensus";
export type AdaptiveProposal = {
  kind: ProposalKind;
  label: string;
  ranking: SignalBreakdown[];
  budgets: { size: number; digits: Digit[] }[];
  weights: { poolSupport: number; contourLevel: number; contourMovement: number; equilibriumStability: number; equilibriumConvergence: number; equilibriumBias: number };
};
export type AdaptiveSelection = {
  position: Pos;
  poolSize: number;
  historyCount: number;
  context: {
    regime: BehaviorRegime;
    entropy20: number | null;
    entropy50: number | null;
    concentration20: number | null;
    volatility20: number | null;
    persistence20: number | null;
    confidence: "low" | "medium" | "high";
  };
  base: IntegratedPosition;
  proposals: AdaptiveProposal[];
  metaBudgets: {size:number;digits:Digit[];meta:AdaptiveProposalMetaSelection}[];
  warnings: string[];
};

const DIGITS: Digit[] = [0,1,2,3,4,5,6,7,8,9];
const clamp = (x:number,lo=0,hi=1) => Math.max(lo,Math.min(hi,x));
const mean = (xs:number[]) => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : 0;
const entropy = (sample:Digit[]) => {
  if (!sample.length) return null;
  const counts = DIGITS.map(d=>sample.filter(x=>x===d).length);
  return -counts.reduce((sum,n)=>n ? sum+(n/sample.length)*Math.log(n/sample.length) : sum,0)/Math.log(10);
};
const rates = (sample:Digit[]) => DIGITS.map(d=>sample.length?sample.filter(x=>x===d).length/sample.length:0);
const rank01 = (values:number[]) => {
  const sorted=[...values].sort((a,b)=>a-b);
  return values.map(v=>sorted.length<2?0.5:sorted.filter(x=>x<v).length/(sorted.length-1));
};
type Weights = AdaptiveProposal["weights"];
const normalize = (w:Weights):Weights => {
  const vals=Object.values(w),total=vals.reduce((a,b)=>a+Math.max(0,b),0)||1;
  return Object.fromEntries(Object.entries(w).map(([k,v])=>[k,Math.max(0,v)/total])) as Weights;
};

/**
 * Context-aware proposal engine. It treats the 14 pools, Z and frequency/equilibrium
 * descriptors as evidence sources, not mandatory selection rules. Context changes
 * the mixture; it never forces a hot/cold direction.
 */
export function buildAdaptiveSelection(
  history: Digit[],
  position: Pos,
  poolSize: number,
  budgets: number[] = [2,3,4,5,6,8,10],
  meta?: {beforeDrawId:number;outcomes:AdaptiveProposalOutcome[];globalCounts?:number[];historyCount?:number;selectorOptions?:MetaSelectorOptions},
): AdaptiveSelection {
  const actualHistoryCount=meta?.historyCount??history.length;
  const base=buildIntegratedPosition(history,position,poolSize,{globalCounts:meta?.globalCounts,historyCount:actualHistoryCount});
  const current=history.slice(-20), prior=history.slice(-40,-20), medium=history.slice(-50);
  const entropy20=entropy(current), entropy50=entropy(medium);
  const concentration20=current.length?Math.max(...rates(current)):null;
  const currentRates=rates(current),priorRates=rates(prior);
  const volatility20=prior.length>=5&&current.length>=5
    ? mean(currentRates.map((v,i)=>Math.abs(v-priorRates[i]))):null;
  const persistence20=prior.length>=5&&current.length>=5
    ? 1-mean(currentRates.map((v,i)=>Math.abs(v-priorRates[i]))):null;

  let regime:BehaviorRegime="mixed";
  if(entropy20!==null&&entropy50!==null&&volatility20!==null){
    if(volatility20>=0.075) regime="transition";
    else if(entropy20<=0.88&&entropy20<=entropy50+0.015) regime="concentration";
    else if(entropy20>=0.96&&entropy20>=entropy50-0.015) regime="dispersion";
  }
  const confidence:AdaptiveSelection["context"]["confidence"] =
    actualHistoryCount<50?"low":actualHistoryCount<150?"medium":"high";

  const rows=base.ranking;
  const pool=rank01(rows.map(r=>r.poolSupport));
  const zLevel=rank01(rows.map(r=>r.contourLevel??0));
  const zMove=rank01(rows.map(r=>Math.abs(r.contourDirection??0)));
  const stability=rank01(rows.map(r=>r.equilibriumStability));
  const convergence=rank01(rows.map(r=>r.equilibriumConvergence));
  const balance=rank01(rows.map(r=>1/(1+Math.abs(r.equilibriumBias))));
  const signal=(weights:Weights)=>rows.map((_,i)=>
    weights.poolSupport*pool[i]+weights.contourLevel*zLevel[i]+weights.contourMovement*zMove[i]+
    weights.equilibriumStability*stability[i]+weights.equilibriumConvergence*convergence[i]+
    weights.equilibriumBias*balance[i]
  );
  const definitions:{kind:ProposalKind;label:string;weights:Weights}[]=[
    {kind:"adaptive",label:"Adaptativa según contexto",weights:normalize({
      poolSupport:0.34+(regime==="concentration"?0.08:0),
      contourLevel:0.14+(regime==="concentration"?0.07:0),
      contourMovement:0.08+(regime==="transition"?0.12:0),
      equilibriumStability:0.18+(regime==="dispersion"?0.06:0),
      equilibriumConvergence:0.14+(regime==="transition"?0.06:0),
      equilibriumBias:0.12,
    })},
    {kind:"continuity",label:"Continuidad y persistencia",weights:normalize({
      poolSupport:0.28,contourLevel:0.12,contourMovement:0.03,
      equilibriumStability:0.30,equilibriumConvergence:0.12,equilibriumBias:0.21,
    })},
    {kind:"transition",label:"Transición y cambio",weights:normalize({
      poolSupport:0.25,contourLevel:0.10,contourMovement:0.24,
      equilibriumStability:0.08,equilibriumConvergence:0.20,equilibriumBias:0.19,
    })},
    {kind:"equilibrium",label:"Equilibrio multiventana",weights:normalize({
      poolSupport:0.25,contourLevel:0.08,contourMovement:0.05,
      equilibriumStability:0.24,equilibriumConvergence:0.18,equilibriumBias:0.26,
    })},
    {kind:"pool-consensus",label:"Consenso de los 14 pools",weights:normalize({
      poolSupport:1,contourLevel:0,contourMovement:0,
      equilibriumStability:0,equilibriumConvergence:0,equilibriumBias:0,
    })},
  ];
  const cleanBudgets=[...new Set(budgets)].filter(n=>Number.isInteger(n)&&n>=1&&n<=10).sort((a,b)=>a-b);
  const proposals=definitions.map(def=>{
    const scores=signal(def.weights);
    const ranking=rows.map((row,i)=>({...row,compositeScore:scores[i]}))
      .sort((a,b)=>b.compositeScore-a.compositeScore||a.digit-b.digit);
    return {
      kind:def.kind,label:def.label,ranking,weights:def.weights,
      budgets:cleanBudgets.map(size=>({size,digits:ranking.slice(0,size).map(row=>row.digit)})),
    };
  });
  const metaBudgets=cleanBudgets.map(size=>{
    const metaSelection=selectAdaptiveProposalWeights(meta?.outcomes??[],{
      beforeDrawId:meta?.beforeDrawId??Math.max(1,actualHistoryCount+1),
      position,poolSize,budget:size,regime,
    },meta?.selectorOptions);
    const rankByKind=new Map(proposals.map(proposal=>[proposal.kind,new Map(proposal.ranking.map((row,index)=>[row.digit,index]))]));
    const mixture=rows.map(row=>{
      const score=PROPOSAL_KINDS.reduce((sum,kind)=>sum+metaSelection.weights[kind]*(10-(rankByKind.get(kind)?.get(row.digit)??9))/10,0);
      return {...row,compositeScore:score};
    }).sort((a,b)=>b.compositeScore-a.compositeScore||a.digit-b.digit);
    return {size,digits:mixture.slice(0,size).map(row=>row.digit),meta:metaSelection};
  });
  return {
    position,poolSize,historyCount:actualHistoryCount,base,
    context:{regime,entropy20,entropy50,concentration20,volatility20,persistence20,confidence},
    proposals,
    metaBudgets,
    warnings:[
      "Motor experimental de propuestas; no calcula probabilidades calibradas ni garantiza resultados.",
      "Pools, tamaño de pool, Contorno Z y frecuencia posicional son fuentes de evidencia, no reglas determinantes.",
      "Las variantes representan hipótesis distintas; ninguna se declara superior sin validación walk-forward común.",
      "La clasificación de contexto describe el pasado reciente y no implica que el siguiente sorteo deba repetir ese régimen.",
      "La mezcla meta-adaptativa usa únicamente outcomes anteriores; sin soporte suficiente conserva pesos uniformes y reporta el nivel de retroceso."
    ],
  };
}
