import React,{useMemo,useState} from "react";
import {buildAdaptiveSelection} from "./research/adaptive-selection-engine";
import type {AdaptiveProposalOutcome} from "./research/adaptive-proposal-meta-selector";
import type {ProposalKind} from "./research/adaptive-selection-engine";
import type {Digit,Pos} from "./research-core";

type PoolDraw={drawId:number;date?:string;digits:number[]};
type EvidenceRow={drawId:number;actual:Digit;hits:Record<string,boolean>};
const KINDS:ProposalKind[]=["adaptive","continuity","transition","equilibrium","pool-consensus"];
const LABELS:Record<string,string>={
 adaptive:"Adaptativa",continuity:"Continuidad",transition:"Transición",
 equilibrium:"Equilibrio", "pool-consensus":"Consenso 14 pools",mixture:"Mezcla meta-adaptativa"
};
const POSITIONS:Pos[]=[0,1,2,3,4];

/**
 * Reconstructs the last 20 chronological outcomes. At each target draw the selector
 * receives only outcomes from earlier targets; outcomes from the current draw are
 * appended after all five positions have been evaluated.
 */
function buildRecentEvidence(draws:PoolDraw[],poolSize:number,budget:number){
 const start=Math.max(0,draws.length-20);
 const outcomes:AdaptiveProposalOutcome[]=[];
 const byPosition:EvidenceRow[][]=POSITIONS.map(()=>[]);
 const targetDraws=draws.slice(start);
 for(const target of targetDraws){
  const index=draws.findIndex(d=>d.drawId===target.drawId);
  const history=draws.slice(0,index);
  const pending:AdaptiveProposalOutcome[]=[];
  for(const position of POSITIONS){
   const actual=target.digits[position] as Digit;
   const result=buildAdaptiveSelection(history.map(d=>d.digits[position] as Digit),position,poolSize,[budget],{
    beforeDrawId:target.drawId,outcomes
   });
   const selected=new Map(result.proposals.map(p=>[p.kind,p.budgets.find(b=>b.size===budget)?.digits??[]]));
   const baseline=selected.get("pool-consensus")??[];
   const hits:Record<string,boolean>={};
   for(const kind of KINDS){
    const hit=(selected.get(kind)??[]).includes(actual);
    hits[kind]=hit;
    pending.push({targetDrawId:target.drawId,position,poolSize,budget,regime:result.context.regime,kind,hit,baselineHit:baseline.includes(actual)});
   }
   const mixture=result.metaBudgets.find(b=>b.size===budget)?.digits??[];
   hits.mixture=mixture.includes(actual);
   byPosition[position].push({drawId:target.drawId,actual,hits});
  }
  outcomes.push(...pending);
 }
 return {byPosition,drawCount:targetDraws.length,trainingCount:Math.max(0,draws.length-targetDraws.length)};
}
export default function NextDrawPoolsPanel({draws,sourceVerified,snapshotSha256}:{draws:PoolDraw[];sourceVerified:boolean;snapshotSha256?:string}){
 const [poolSize,setPoolSize]=useState(3),[budget,setBudget]=useState(5);
 const sorted=useMemo(()=>[...draws].sort((a,b)=>a.drawId-b.drawId),[draws]);
 const latest=sorted.at(-1);
 const adaptive=useMemo(()=>POSITIONS.map(position=>buildAdaptiveSelection(
  sorted.map(draw=>draw.digits[position] as Digit),position,poolSize,[budget]
  // The live dashboard has no frozen prospective ledger yet. Until one exists,
  // meta-weights remain uniform rather than learning from reconstructed outcomes.
  ,undefined
 )),[sorted,poolSize,budget]);
 const evidence=useMemo(()=>buildRecentEvidence(sorted,poolSize,budget),[sorted,poolSize,budget]);
 const versions=[{id:"V1",name:"Motor adaptativo multifactorial",status:"experimental"}];
 return <section className="space-y-4 rounded-2xl border border-cyan-800/50 bg-slate-900/50 p-4 md:p-5">
  <header className="flex flex-wrap items-start justify-between gap-3">
   <div><div className="text-[10px] font-black uppercase tracking-[.2em] text-cyan-300">TRIS · propuestas del algoritmo</div>
    <h2 className="mt-1 text-2xl font-bold text-white">Próximo sorteo</h2>
    <p className="mt-1 text-sm text-slate-400">Una salida integrada por posición; los 14 pools, Contorno Z y equilibrio funcionan como evidencia interna del motor.</p>
   </div>
   <div className="rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-right"><div className="text-[10px] uppercase tracking-wider text-slate-500">Concurso objetivo</div>
    <div className="text-xl font-black text-cyan-200">{latest?"#"+(latest.drawId+1):"—"}</div>
    <div className="text-[10px] text-slate-500">Corte #{latest?.drawId??"—"}</div>
   </div>
  </header>
  <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
   <label className="text-xs text-slate-300">Tamaño interno de pool <select value={poolSize} onChange={e=>setPoolSize(Number(e.target.value))} className="ml-2 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5">{Array.from({length:9},(_,i)=>i+2).map(n=><option key={n} value={n}>{n}</option>)}</select></label>
   <label className="text-xs text-slate-300">Dígitos propuestos <select value={budget} onChange={e=>setBudget(Number(e.target.value))} className="ml-2 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5">{Array.from({length:9},(_,i)=>i+2).map(n=><option key={n} value={n}>{n}</option>)}</select></label>
   <span className={sourceVerified?"ml-auto text-[10px] text-emerald-300":"ml-auto text-[10px] text-amber-300"}>{sourceVerified?"Fuente canónica verificada":"Fuente no verificada · salida provisional"}</span>
  </div>
  <section className="space-y-3">
   <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold text-cyan-100">Propuestas vigentes · {versions[0].id}</h3><p className="text-[10px] text-slate-500">{versions[0].name} · {budget} candidatos por posición · histórico hasta #{latest?.drawId??"—"}</p></div>
    <span className="rounded-full border border-amber-700/50 px-2 py-1 text-[10px] text-amber-200">En revisión · experimental</span>
   </div>
   <div className="grid gap-3 xl:grid-cols-2">{adaptive.map((result,position)=>{
    const proposal=result.proposals.find(p=>p.kind==="adaptive");
    const mixture=result.metaBudgets.find(b=>b.size===budget);
    return <article key={position} className="rounded-xl border border-cyan-900/50 bg-slate-950/70 p-3 md:p-4">
     <div className="flex items-center justify-between gap-2"><h4 className="text-sm font-bold text-cyan-200">R{position+1}</h4><span className="text-[9px] text-slate-500">{result.context.regime} · contexto {result.context.confidence}</span></div>
     <div className="mt-2 flex flex-wrap gap-2">{(proposal?.budgets.find(b=>b.size===budget)?.digits??[]).map(d=><span key={d} className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-cyan-400/40 bg-cyan-500/15 font-mono text-base font-black text-cyan-100">{d}</span>)}</div>
     <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2"><span className="text-[10px] font-semibold text-violet-200">Mezcla meta-adaptativa</span><span className="text-[9px] text-slate-500">Pesos uniformes en vivo · sin ledger prospectivo</span></div>
     <div className="mt-1 flex flex-wrap gap-2">{(mixture?.digits??[]).map(d=><span key={d} className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-violet-400/30 bg-violet-500/10 font-mono text-xs font-bold text-violet-100">{d}</span>)}</div>
    </article>;
   })}</div>
   <p className="text-[10px] text-slate-500">Las variantes de continuidad, transición, equilibrio y consenso se conservan para revisión y comparación en la evidencia inferior; no se presentan como cinco pronósticos independientes.</p>
  </section>
  <section className="space-y-3 rounded-xl border border-emerald-900/50 bg-slate-950/70 p-3 md:p-4">
   <div><div className="text-[10px] font-black uppercase tracking-wider text-emerald-300">Revisión de propuestas · ventana móvil</div><h3 className="mt-1 text-sm font-bold text-emerald-100">Evidencia de los últimos {evidence.drawCount} sorteos</h3>
    <p className="mt-1 text-[10px] text-slate-400">Cada posición se evalúa por separado. Un acierto significa que el dígito ganador de esa posición estaba dentro de los {budget} candidatos propuestos antes del sorteo.</p>
   </div>
   {evidence.drawCount===0?<p className="text-xs text-amber-200">No hay sorteos suficientes para construir la ventana de revisión.</p>:<div className="space-y-4">{evidence.byPosition.map((rows,position)=>{
    const names=[...KINDS,"mixture"];
    return <article key={position} className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
     <h4 className="mb-2 text-xs font-bold text-emerald-200">Posición R{position+1} · {rows.length} sorteos</h4>
     <div className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">{names.map(kind=>{
      const hits=rows.filter(row=>row.hits[kind]).length;
      const pct=rows.length?100*hits/rows.length:0;
      return <div key={kind} className="rounded-md border border-slate-800 bg-slate-950/70 p-2">
       <div className="flex items-center justify-between gap-2"><span className="text-[10px] font-semibold text-slate-200">{LABELS[kind]}</span><span className="font-mono text-xs font-bold text-emerald-200">{hits}/{rows.length}</span></div>
       <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-emerald-500" style={{width:pct+"%"}}/></div>
       <div className="mt-1 text-right text-[9px] text-slate-500">{pct.toFixed(1)}% de cobertura</div>
      </div>;
     })}</div>
     <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[560px] text-[9px]"><thead><tr className="text-slate-500"><th className="p-1 text-left">Concurso</th><th className="p-1">Ganador</th>{names.map(k=><th key={k} className="p-1">{LABELS[k]}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.drawId} className="border-t border-slate-800/70 text-center"><td className="p-1 text-left text-slate-400">#{row.drawId}</td><td className="p-1 font-mono font-bold text-white">{row.actual}</td>{names.map(k=><td key={k} className="p-1">{row.hits[k]?<span className="text-emerald-300">✓</span>:<span className="text-slate-700">·</span>}</td>)}</tr>)}</tbody></table></div>
    </article>;
   })}</div>}
   <p className="text-[9px] text-amber-200/70">Revisión histórica reconstruida, no registro prospectivo congelado. La mezcla meta-adaptativa se actualiza dentro de la ventana solo con sorteos anteriores; la primera observación no tiene historial de aprendizaje. Estos porcentajes miden cobertura retrospectiva y no son probabilidades futuras.</p>
  </section>
  <footer className="space-y-1 border-t border-slate-800 pt-3 text-[10px] text-slate-500">
   <p>Versionado de revisión: V1 · motor multifactorial adaptativo. Los cambios futuros se publicarán como V2, V3… y se compararán con la misma ventana, los mismos presupuestos y el mismo corte histórico.</p>
   <p>{sorted.length} sorteos disponibles · {latest?.date??"Fecha no informada"} · {snapshotSha256?"SHA-256 "+snapshotSha256.slice(0,16):"Huella no disponible"}</p>
   <p>Los 14 pools y los contornos permanecen como componentes del algoritmo; no son reglas determinantes. Ninguna versión se declara mejor sin validación cronológica y seguimiento prospectivo.</p>
  </footer>
 </section>;
}
