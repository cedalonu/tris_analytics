import React,{useMemo} from "react";
import {buildMotorReport} from "./MotorsStrategyPanel";
import {buildAdaptiveSelection,type ProposalKind} from "./research/adaptive-selection-engine";
import {PROPOSAL_KINDS,type AdaptiveProposalOutcome} from "./research/adaptive-proposal-meta-selector";
import type {Digit,Pos} from "./research-core";
import {buildR3MotorRankings} from "./research/r3-motor-generator";
import {buildR4GaltonRanking} from "./research/r4-galton-order";
import {buildR5GaltonRanking} from "./research/r5-galton-order";

type Draw={drawId:number;date?:string;digits:number[]};
const POSITIONS:Pos[]=[0,1,2,3,4];
const LABELS:Record<string,string>={motors:"Motores",consensus:"Consenso",transition:"Transición",continuity:"Continuidad",adaptive:"Adaptativa",mixture:"Mezcla",complementary:"Complementaria",equilibrium:"Equilibrio",motorM0:"Motor M0 · ventana 20",r4Galton:"Galton determinista · G2-B",r5Galton:"Galton determinista · G4-B"};
const CONFIG:Record<number,string[]>={1:["motors"],2:["consensus","equilibrium"],3:["motorM0"],4:["r4Galton"],5:["r5Galton"]};
const R5_G2_VARIANTS=[
 {id:"G2-A",rankWeight:0.5,layers:7,thresholdStart:0.25,priority:"alternate" as const},
 {id:"G2-B",rankWeight:0.8,layers:11,thresholdStart:0.25,priority:"alternate" as const},
 {id:"G2-C",rankWeight:0.68,layers:9,thresholdStart:0.25,priority:"left-first" as const},
 {id:"G2-D",rankWeight:0.68,layers:9,thresholdStart:0.25,priority:"right-first" as const},
 ];
const R5_G3_VARIANTS=[
 {id:"G3-A",neighborCoupling:0.25,forceDamping:1,layers:9,thresholdStart:0.25},
 {id:"G3-B",neighborCoupling:0.5,forceDamping:0.85,layers:9,thresholdStart:0.25},
 {id:"G3-C",neighborCoupling:0.75,forceDamping:0.7,layers:11,thresholdStart:0.2},
];
const R5_ACTIVE_G4B={trajectoryMemory:0.5,velocityRetention:0.65,layers:9,thresholdStart:0.25} as const;
const R4_ACTIVE_G2B={rankDisagreementWeight:0.8,layers:11,thresholdStart:0.25,priority:"alternate"} as const;
const R5_G4_VARIANTS=[
 {id:"G4-A",trajectoryMemory:0.25,velocityRetention:0.5,layers:9,thresholdStart:0.25},
 {id:"G4-B",trajectoryMemory:0.5,velocityRetention:0.65,layers:9,thresholdStart:0.25},
 {id:"G4-C",trajectoryMemory:0.75,velocityRetention:0.8,layers:11,thresholdStart:0.2},
];
type Ranked={digit:Digit;score:number};
const rankDigits=(scores:number[]):Ranked[]=>Array.from({length:10},(_,digit)=>({digit:digit as Digit,score:scores[digit]})).sort((a,b)=>b.score-a.score||a.digit-b.digit);
function combineRankings(rankings:Digit[][]):Digit[]{
 const scores=Array(10).fill(0);
 rankings.forEach(ranking=>ranking.forEach((digit,index)=>{scores[digit]+=10-index;}));
 return rankDigits(scores).map(x=>x.digit);
}
function complementaryRanking(pools:Record<string,Digit[]>,consensus:Digit[],poolSize:number):Digit[]{
 const ids=Object.keys(pools).sort(),top=consensus.slice(0,Math.min(3,poolSize));
 const memberships=Array.from({length:10},(_,d)=>ids.filter(id=>pools[id].includes(d as Digit)).length);
 const diversity=Array.from({length:10},(_,d)=>{
  const member=new Set(ids.filter(id=>pools[id].includes(d as Digit)));
  const similarities=top.filter(other=>other!==d).map(other=>{
   const otherSet=new Set(ids.filter(id=>pools[id].includes(other as Digit)));
   const union=new Set([...member,...otherSet]);
   let intersection=0;member.forEach(id=>{if(otherSet.has(id))intersection++;});
   return union.size?intersection/union.size:0;
  });
  return similarities.length?1-similarities.reduce((a,b)=>a+b,0)/similarities.length:1;
 });
 const voteRank=rankDigits(memberships).reduce((a,x,i)=>{a[x.digit]=10-i;return a;},Array(10).fill(0));
 const divRank=rankDigits(diversity).reduce((a,x,i)=>{a[x.digit]=10-i;return a;},Array(10).fill(0));
 return rankDigits(Array.from({length:10},(_,d)=>.7*voteRank[d]+.3*divRank[d])).map(x=>x.digit);
}
function strategyRankings(history:Digit[],position:Pos,poolSize:number,budget:number,outcomes:AdaptiveProposalOutcome[],beforeDrawId:number){
 const selection=buildAdaptiveSelection(history,position,poolSize,[budget],{beforeDrawId,outcomes});
 const byKind=new Map(selection.proposals.map(p=>[p.kind,p.ranking.map(x=>x.digit)]));
 const consensus=byKind.get("pool-consensus")??Array.from({length:10},(_,i)=>i as Digit);
 const continuity=byKind.get("continuity")??consensus;
 const transition=byKind.get("transition")??consensus;
 const adaptive=byKind.get("adaptive")??consensus;
 const equilibrium=byKind.get("equilibrium")??consensus;
 const complementary=complementaryRanking(selection.base.pools,consensus,poolSize);
 const meta=selection.metaBudgets.find(x=>x.size===budget)?.meta;
 const mixScores=Array(10).fill(0);
 if(meta)for(const kind of PROPOSAL_KINDS){const ranking=byKind.get(kind)??consensus;ranking.forEach((digit,index)=>{mixScores[digit]+=meta.weights[kind]*(10-index);});}
 const mixture=meta?rankDigits(mixScores).map(x=>x.digit):combineRankings([adaptive,consensus]);
 const motorM0=buildR3MotorRankings(history,20).M0.slice(0,10);
 return {selection,rankings:{consensus,continuity,transition,adaptive,equilibrium,complementary,mixture,motorM0}};
}
function rankingForPosition(position:number,rankings:Record<string,Digit[]>):Digit[]{
 return combineRankings(CONFIG[position].map(name=>rankings[name]??[]));
}
function candidatesForPosition(position:number,rankings:Record<string,Digit[]>):Digit[]{
 return rankingForPosition(position,rankings).slice(0,5);
}
type R5ExtendedRow={drawId:number;hits:Record<string,boolean>};
function buildR5ExtendedComparison(sorted:Draw[],poolSize:number,budget:number){
 const start=Math.max(82,sorted.length-100),outcomes:AdaptiveProposalOutcome[]=[],rows:R5ExtendedRow[]=[];
 if(start>=sorted.length)return null;
 for(let index=start;index<sorted.length;index++){
  const target=sorted[index],history=sorted.slice(0,index).map(d=>d.digits[4] as Digit);
  const result=strategyRankings(history,4,poolSize,budget,outcomes,target.drawId);
  const transition=result.rankings.transition,complementary=result.rankings.complementary,actual=target.digits[4] as Digit;
  const ranked:Record<string,Digit[]>={BASE:combineRankings([transition,complementary]).slice(0,5),G1:buildR5GaltonRanking({transition,complementary,history}).final.slice(0,5)};
  for(const v of R5_G2_VARIANTS)ranked[v.id]=buildR5GaltonRanking({transition,complementary,history,rankDisagreementWeight:v.rankWeight,layers:v.layers,thresholdStart:v.thresholdStart,priority:v.priority}).final.slice(0,5);
  for(const v of R5_G3_VARIANTS)ranked[v.id]=buildR5GaltonRanking({transition,complementary,history,neighborCoupling:v.neighborCoupling,forceDamping:v.forceDamping,layers:v.layers,thresholdStart:v.thresholdStart}).final.slice(0,5);
  for(const v of R5_G4_VARIANTS)ranked[v.id]=buildR5GaltonRanking({transition,complementary,history,trajectoryMemory:v.trajectoryMemory,velocityRetention:v.velocityRetention,layers:v.layers,thresholdStart:v.thresholdStart}).final.slice(0,5);
  rows.push({drawId:target.drawId,hits:Object.fromEntries(Object.entries(ranked).map(([id,pool])=>[id,pool.includes(actual)]))});
  const baseline=result.rankings.consensus.includes(actual);
  for(const kind of PROPOSAL_KINDS){
   const hit=(result.rankings[kind==="pool-consensus"?"consensus":kind]??[]).slice(0,budget).includes(actual);
   outcomes.push({targetDrawId:target.drawId,position:4,poolSize,budget,regime:result.selection.context.regime,kind,hit,baselineHit:baseline});
  }
 }
 const discoveryN=Math.floor(rows.length*0.5),validationN=Math.floor(rows.length*0.25);
 const segments=[{id:"Discovery",rows:rows.slice(0,discoveryN)},{id:"Validación",rows:rows.slice(discoveryN,discoveryN+validationN)},{id:"Holdout",rows:rows.slice(discoveryN+validationN)}];
 const ids=["BASE","G1",...R5_G2_VARIANTS.map(v=>v.id),...R5_G3_VARIANTS.map(v=>v.id),...R5_G4_VARIANTS.map(v=>v.id)];
 return {n:rows.length,firstDrawId:rows[0].drawId,lastDrawId:rows[rows.length-1].drawId,segments:segments.map(s=>({id:s.id,n:s.rows.length,firstDrawId:s.rows[0]?.drawId??null,lastDrawId:s.rows.at(-1)?.drawId??null,results:ids.map(id=>({id,hits:s.rows.filter(r=>r.hits[id]).length}))}))};
}
type HitRow={drawId:number;result:string;actual:number[];candidates:number[][];rankings:number[][];hits:number;r5Base?:number[];r5Galton?:number[];r5BaseHit?:boolean;r5GaltonHit?:boolean};
export function buildV4Report(draws:Draw[],poolSize:number,budget:number,evaluationWindow=20,options:{includeR5Diagnostics?:boolean;includeExtendedComparison?:boolean}={}){
 const sorted=[...draws].filter(d=>Number.isInteger(d.drawId)&&d.digits?.length===5&&d.digits.every(x=>Number.isInteger(x)&&x>=0&&x<=9)).sort((a,b)=>a.drawId-b.drawId);
 if(sorted.length<82)return null;
 const motors=buildMotorReport(sorted as any,evaluationWindow,10);if(!motors)return null;
 const start=evaluationWindow===20?Math.max(0,sorted.length-20):Math.max(82,sorted.length-evaluationWindow),outcomes:AdaptiveProposalOutcome[]=[];
 const backtest:HitRow[]=[];let r5BaseHits=0,r5GaltonHits=0;const r5G2Hits=Object.fromEntries(R5_G2_VARIANTS.map(v=>[v.id,0])) as Record<string,number>;const r5G3Hits=Object.fromEntries(R5_G3_VARIANTS.map(v=>[v.id,0])) as Record<string,number>;const r5G4Hits=Object.fromEntries(R5_G4_VARIANTS.map(v=>[v.id,0])) as Record<string,number>;
 for(let index=start;index<sorted.length;index++){
  const target=sorted[index],historyDraws=sorted.slice(0,index),actual=target.digits as number[];
  const candidates:number[][]=[[],[],[],[],[]],rankings:number[][]=[[],[],[],[],[]],pending:AdaptiveProposalOutcome[]=[];let r5Base:number[]|undefined,r5Galton:number[]|undefined;
  for(const position of POSITIONS){
   if(position===0){
    const motorRow=motors.backtest.find(x=>x.drawId===target.drawId)?.positions[0];
    const previous=historyDraws.at(-1)?.digits[0]??0;
    rankings[0]=(motorRow?.candidates??[]).map((inc:number)=>(previous+inc)%10);
    candidates[0]=rankings[0].slice(0,5);
    continue;
   }
   const history=historyDraws.map(d=>d.digits[position] as Digit);
   const result=strategyRankings(history,position,poolSize,budget,outcomes,target.drawId);
   if(position===4){
    r5Base=combineRankings([result.rankings.transition,result.rankings.complementary]).slice(0,5);
    r5Galton=buildR5GaltonRanking({transition:result.rankings.transition,complementary:result.rankings.complementary,history,...R5_ACTIVE_G4B}).final;
    rankings[position]=r5Galton;
    if(options.includeR5Diagnostics!==false){
     for(const variant of R5_G2_VARIANTS){const ranked=buildR5GaltonRanking({transition:result.rankings.transition,complementary:result.rankings.complementary,history,rankDisagreementWeight:variant.rankWeight,layers:variant.layers,thresholdStart:variant.thresholdStart,priority:variant.priority}).final.slice(0,5);r5G2Hits[variant.id]+=Number(ranked.includes(actual[position] as Digit));}
     for(const variant of R5_G3_VARIANTS){const ranked=buildR5GaltonRanking({transition:result.rankings.transition,complementary:result.rankings.complementary,history,neighborCoupling:variant.neighborCoupling,forceDamping:variant.forceDamping,layers:variant.layers,thresholdStart:variant.thresholdStart}).final.slice(0,5);r5G3Hits[variant.id]+=Number(ranked.includes(actual[position] as Digit));}
     for(const variant of R5_G4_VARIANTS){const ranked=buildR5GaltonRanking({transition:result.rankings.transition,complementary:result.rankings.complementary,history,trajectoryMemory:variant.trajectoryMemory,velocityRetention:variant.velocityRetention,layers:variant.layers,thresholdStart:variant.thresholdStart}).final.slice(0,5);r5G4Hits[variant.id]+=Number(ranked.includes(actual[position] as Digit));}
    }
    candidates[position]=r5Galton.slice(0,5);
    r5BaseHits+=Number(r5Base.includes(actual[position] as Digit));
    r5GaltonHits+=Number(r5Galton.includes(actual[position] as Digit));
   }else if(position===3){
    rankings[position]=buildR4GaltonRanking({continuity:result.rankings.continuity,history,...R4_ACTIVE_G2B}).final;
    candidates[position]=rankings[position].slice(0,5);
   }else {rankings[position]=rankingForPosition(position+1,result.rankings);candidates[position]=rankings[position].slice(0,5);}
   const baseline=result.rankings.consensus.includes(actual[position] as Digit);
   for(const kind of PROPOSAL_KINDS){
    const hit=(result.rankings[kind==="pool-consensus"?"consensus":kind]??[]).slice(0,budget).includes(actual[position] as Digit);
    pending.push({targetDrawId:target.drawId,position,poolSize,budget,regime:result.selection.context.regime,kind,hit,baselineHit:baseline});
   }
  }
  outcomes.push(...pending);
  backtest.push({drawId:target.drawId,result:actual.join(""),actual,candidates,rankings,hits:candidates.filter((pool,p)=>pool.includes(actual[p])).length,r5Base,r5Galton,r5BaseHit:r5Base?.includes(actual[4] as Digit),r5GaltonHit:r5Galton?.includes(actual[4] as Digit)});
 }
 const history=sorted.map(d=>d.digits),last=sorted.at(-1)!;
 const forecastRankings:number[][]=[motors.forecast[0].digits.slice()];
 for(const position of [1,2,3,4] as Pos[]){
  const result=strategyRankings(history.map(row=>row[position] as Digit),position,poolSize,budget,outcomes,last.drawId+1);
  forecastRankings[position]=position===4?buildR5GaltonRanking({transition:result.rankings.transition,complementary:result.rankings.complementary,history:history.map(row=>row[position] as Digit),...R5_ACTIVE_G4B}).final:position===3?buildR4GaltonRanking({continuity:result.rankings.continuity,history:history.map(row=>row[position] as Digit),...R4_ACTIVE_G2B}).final:rankingForPosition(position+1,result.rankings);
 }
 const forecast=forecastRankings.map(ranking=>ranking.slice(0,5));
 return {latest:last,nextDraw:last.drawId+1,forecast,forecastRankings,backtest,totalHits:backtest.reduce((n,r)=>n+r.hits,0),byPosition:POSITIONS.map(p=>backtest.filter(r=>r.candidates[p].includes(r.actual[p])).length),r5Comparison:{baseHits:r5BaseHits,galtonHits:r5GaltonHits,g2Variants:R5_G2_VARIANTS.map(v=>({id:v.id,hits:r5G2Hits[v.id],params:v})),g3Variants:R5_G3_VARIANTS.map(v=>({id:v.id,hits:r5G3Hits[v.id],params:v})),g4Variants:R5_G4_VARIANTS.map(v=>({id:v.id,hits:r5G4Hits[v.id],params:v})),n:backtest.length},r5ExtendedComparison:options.includeExtendedComparison===false?null:buildR5ExtendedComparison(sorted,poolSize,budget),datasetCount:sorted.length};
}
const pct=(n:number)=>n.toFixed(1)+"%";
export default function HybridV4Panel({draws,poolSize=3,budget=5,onClose}:{draws:Draw[];poolSize?:number;budget?:number;onClose:()=>void}){
 const report=useMemo(()=>buildV4Report(draws,poolSize,budget),[draws,poolSize,budget]);
 return <div className="fixed inset-0 z-[250] flex items-center justify-center bg-[#030712]/95 p-2 md:p-5"><div className="flex max-h-[96vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-fuchsia-800/60 bg-slate-950 shadow-2xl">
  <header className="flex shrink-0 items-center justify-between border-b border-slate-800 p-3"><div><div className="text-[10px] font-black uppercase tracking-[.2em] text-fuchsia-300">TRIS · algoritmo V4</div><h2 className="text-xl font-black text-white">Algoritmo V4 · selección por posición</h2><p className="text-[10px] text-slate-400">Combinación determinista de rankings · {budget} candidatos · pool base {poolSize}</p></div><button onClick={onClose} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200">Cerrar ×</button></header>
  {!report?<div className="m-4 rounded-xl border border-amber-800/50 p-4 text-sm text-amber-200">Se requieren al menos 82 sorteos válidos para la ventana de 20 sorteos y el entrenamiento previo de motores.</div>:<div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 md:p-4">
   <div className="flex flex-wrap justify-between gap-2 text-[10px] text-slate-400"><span>Último concurso #{report.latest.drawId} · {report.latest.digits.join("")} · siguiente #{report.nextDraw}</span><span>Backtest cronológico #{report.backtest[0]?.drawId}–#{report.backtest.at(-1)?.drawId}</span></div>
   <section className="rounded-xl border border-fuchsia-800/40 bg-fuchsia-950/10 p-3"><h3 className="text-sm font-bold text-fuchsia-200">Configuración fija V4</h3><div className="mt-2 grid gap-2 sm:grid-cols-5">{POSITIONS.map(p=><article key={p} className="rounded-lg border border-slate-800 bg-slate-950 p-2"><b className="text-xs text-white">R{p+1}</b><div className="mt-1 text-[10px] text-slate-400">{CONFIG[p+1].map(x=>LABELS[x]).join(" + ")}</div><div className="mt-2 flex flex-wrap gap-1">{(report.forecast[p]??[]).map((d,i)=><span key={i} className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-fuchsia-500/40 bg-fuchsia-500/10 font-mono text-xs font-bold text-fuchsia-100">{d}</span>)}</div></article>)}</div><p className="mt-2 text-[9px] text-slate-500">La combinación usa suma Borda determinista: cada estrategia aporta 10 puntos al primer dígito, 9 al segundo, hasta 1 al décimo; se ordena por puntuación y los empates se resuelven por dígito ascendente.</p></section>
   {report.r5ExtendedComparison&&<section className="rounded-xl border border-fuchsia-800/40 bg-fuchsia-950/10 p-3"><div className="flex flex-wrap items-end justify-between gap-2"><div><h3 className="text-sm font-bold text-fuchsia-200">R5 · evaluación cronológica ampliada</h3><p className="text-[10px] text-slate-400">Hasta 100 sorteos evaluados; todos los motores reciben exactamente los mismos concursos y solo el historial previo. {report.r5ExtendedComparison.firstDrawId}–{report.r5ExtendedComparison.lastDrawId}.</p></div><div className="text-right text-xs text-slate-300">{report.r5ExtendedComparison.n} sorteos</div></div><div className="mt-3 grid gap-3 md:grid-cols-3">{report.r5ExtendedComparison.segments.map(segment=><div key={segment.id} className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-2"><div className="mb-2 flex justify-between text-xs font-bold text-white"><span>{segment.id}</span><span>{segment.n} sorteos · {segment.firstDrawId??"—"}–{segment.lastDrawId??"—"}</span></div><table className="w-full text-[10px]"><thead><tr className="text-slate-500"><th className="py-1 text-left">Motor</th><th className="py-1 text-right">Aciertos</th><th className="py-1 text-right">%</th></tr></thead><tbody>{segment.results.map(row=><tr key={row.id} className="border-t border-slate-800"><td className="py-1 text-slate-300">{row.id}</td><td className="py-1 text-right font-mono text-white">{row.hits}/{segment.n}</td><td className="py-1 text-right font-mono text-slate-400">{segment.n?(row.hits/segment.n*100).toFixed(1):"—"}%</td></tr>)}</tbody></table></div>)}</div><p className="mt-2 text-[9px] text-amber-200/70">Los parámetros G1–G4 se mantienen fijos. Discovery y validación son descriptivos; el holdout se reporta aparte y no se usa para reajustar ni seleccionar parámetros. Esto mide inclusión en 5 candidatos, no capacidad de predecir sorteos futuros.</p></section>}
   <section className="rounded-xl border border-emerald-800/40 bg-emerald-950/10 p-3"><div className="flex flex-wrap items-end justify-between gap-2"><div><h3 className="text-sm font-bold text-emerald-200">Desempeño walk-forward · últimos 20 sorteos</h3><p className="text-[10px] text-slate-500">Cada sorteo se predice usando únicamente concursos anteriores. 5 candidatos por posición.</p></div><div className="text-right"><div className="text-2xl font-black text-emerald-200">{report.totalHits}/100</div><div className="text-[10px] text-slate-400">{pct(report.totalHits)} de posiciones incluidas</div></div></div>
    <div className="mt-3 grid grid-cols-5 gap-1.5">{report.byPosition.map((hits,i)=><div key={i} className="rounded-lg border border-slate-800 bg-slate-950 p-2 text-center"><div className="text-[10px] text-slate-400">R{i+1}</div><div className="text-lg font-black text-white">{hits}/20</div><div className="text-[9px] text-slate-500">{pct(hits/20*100)}</div></div>)}</div>
    <div className="mt-3 rounded-lg border border-amber-800/40 bg-amber-950/10 p-3"><div className="grid grid-cols-2 gap-2 text-center"><div><div className="text-[10px] text-slate-400">R5 Base · Transición + Complementaria</div><div className="text-xl font-black text-amber-200">{report.r5Comparison.baseHits}/20</div></div><div><div className="text-[10px] text-slate-400">R5 G4-B · Galton activo</div><div className="text-xl font-black text-emerald-200">{report.r5Comparison.galtonHits}/20</div></div></div><div className="mt-2 grid grid-cols-4 gap-1.5">{report.r5Comparison.g2Variants.map(v=><div key={v.id} className="rounded border border-slate-800 bg-slate-950 p-2 text-center"><div className="text-[10px] font-bold text-cyan-200">{v.id}</div><div className="text-sm font-black text-white">{v.hits}/20</div><div className="text-[8px] text-slate-500">w={v.params.rankWeight} · {v.params.layers} capas · {v.params.priority}</div></div>)}</div><p className="mt-2 text-[9px] text-slate-500">G2: sensibilidad de pesos, capas, umbral y prioridad. Mismo walk-forward de 20 sorteos; comparativo preliminar, no promoción ni prueba de ventaja estable.</p><div className="mt-3 grid grid-cols-3 gap-2">{report.r5Comparison.g3Variants.map(v=><div key={v.id} className="rounded-lg border border-amber-800/50 bg-slate-900 p-2"><div className="text-[10px] font-bold text-amber-200">{v.id}</div><div className="text-sm font-black text-white">{v.hits}/20</div><div className="text-[8px] text-slate-500">acoplamiento {v.params.neighborCoupling} · amortiguación {v.params.forceDamping}</div></div>)}</div><p className="mt-2 text-[9px] text-slate-500">G3: fuerza acoplada entre dígitos vecinos y amortiguación de trayectoria. Evaluación exploratoria sobre los mismos 20 sorteos.</p><div className="mt-3 grid grid-cols-3 gap-2">{report.r5Comparison.g4Variants.map(v=><div key={v.id} className="rounded-lg border border-fuchsia-800/50 bg-slate-900 p-2"><div className="text-[10px] font-bold text-fuchsia-200">{v.id}</div><div className="text-sm font-black text-white">{v.hits}/20</div><div className="text-[8px] text-slate-500">memoria {v.params.trajectoryMemory} · retención {v.params.velocityRetention}</div></div>)}</div><p className="mt-2 text-[9px] text-slate-500">G4: memoria de trayectoria e inercia por dígito entre capas. G4-B queda como variante activa de R5; G1–G4-C permanecen visibles como comparadores históricos. La selección es experimental y no implica una probabilidad calibrada.</p></div><div className="mt-3 overflow-x-auto rounded-lg border border-slate-800"><table className="w-full min-w-[900px] text-[10px]"><thead className="sticky top-0 bg-slate-900 text-slate-400"><tr><th className="p-2 text-left">Concurso</th><th className="p-2">Resultado</th>{POSITIONS.map(p=><th key={p} className="p-2">R{p+1} · candidatos</th>)}<th className="p-2">Aciertos</th></tr></thead><tbody>{[...report.backtest].reverse().map(row=><tr key={row.drawId} className="border-t border-slate-800/80"><td className="p-2 font-mono text-slate-300">#{row.drawId}</td><td className="p-2 text-center font-mono font-bold text-white">{row.result}</td>{row.candidates.map((pool,p)=><td key={p} className="p-2 text-center"><div className="font-mono text-slate-300">{pool.map((d,i)=><span key={i} className={d===row.actual[p]?"rounded bg-emerald-900/60 px-0.5 font-black text-emerald-200":""}>{d}{i<pool.length-1?" · ":""}</span>)}</div><div className={pool.includes(row.actual[p])?"mt-1 text-emerald-300":"mt-1 text-slate-600"}>Real: {row.actual[p]} · {pool.includes(row.actual[p])?"INCLUIDO":"FUERA"}</div></td>)}<td className="p-2 text-center font-bold text-emerald-200">{row.hits}/5</td></tr>)}</tbody></table></div>
   </section>
   <section className="rounded-xl border border-slate-800 bg-slate-900/30 p-3"><h3 className="text-xs font-bold text-slate-200">Reglas de determinismo y trazabilidad</h3><ul className="mt-2 list-disc space-y-1 pl-4 text-[10px] text-slate-400"><li>No usa aleatoriedad, semillas, timestamps ni orden de llegada como criterio.</li><li>Los sorteos se ordenan por ID ascendente; cada backtest solo recibe el historial anterior al objetivo.</li><li>Los empates de todos los rankings se resuelven por dígito ascendente; el orden de motores ya está fijado en el motor original.</li><li>Consenso, continuidad, transición, adaptativa, mezcla y equilibrio reutilizan el motor de propuestas existente. R3 usa exclusivamente el ranking M0 con ventana de 20 incrementos. R1, R2, R4 y R5 conservan exactamente la composición de V3.</li><li>Complementaria usa consenso de 14 pools y diversidad Jaccard frente a los tres primeros del consenso; ponderación 70/30, con desempate numérico.</li><li>La combinación final es Borda con puntuación entera y desempate numérico. R1 conserva el expansor por rondas de Motores. R5 G4-B activo: base por ranking combinado Transición/Complementaria; fuerza determinista de desacuerdo entre rangos (68%) y momentum posicional reciente vs. ventana anterior (32%); memoria de trayectoria 0.50, retención de velocidad 0.65, 9 capas y umbral inicial 0.25; swaps adyacentes, sin RNG. R1–R4 no se modifican.</li></ul><p className="mt-3 border-t border-slate-800 pt-2 text-[10px] text-amber-200/70">Experimental. El 20-sorteos es un diagnóstico corto, no una probabilidad calibrada ni prueba de ventaja. Debe compararse con V1 y un benchmark uniforme antes de promoverse.</p></section>
  </div>}
 </div></div>;
}
