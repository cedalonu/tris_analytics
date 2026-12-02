import React,{useEffect,useMemo,useState} from "react";
import MotorsStrategyPanel from "./MotorsStrategyPanel";
import HybridV2Panel from "./HybridV2Panel";
import HybridV3Panel from "./HybridV3Panel";
import HybridV4Panel,{buildV4Report} from "./HybridV4Panel";
import R3MotorExperimentPanel from "./R3MotorExperimentPanel";
import {buildAdaptiveSelection} from "./research/adaptive-selection-engine";
import type {AdaptiveProposalOutcome} from "./research/adaptive-proposal-meta-selector";
import type {ProposalKind} from "./research/adaptive-selection-engine";
import type {Digit,Pos} from "./research-core";

type PoolDraw={drawId:number;date?:string;digits:number[]};
type EvidenceRow={drawId:number;actual:Digit;hits:Record<string,boolean>;proposals:Record<string,Digit[]>};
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
   const hits:Record<string,boolean>={},proposals:Record<string,Digit[]>={};
   for(const kind of KINDS){
    proposals[kind]=(selected.get(kind)??[]) as Digit[];
    const hit=(selected.get(kind)??[]).includes(actual);
    hits[kind]=hit;
    pending.push({targetDrawId:target.drawId,position,poolSize,budget,regime:result.context.regime,kind,hit,baselineHit:baseline.includes(actual)});
   }
   const mixture=result.metaBudgets.find(b=>b.size===budget)?.digits??[];
   hits.mixture=mixture.includes(actual);
   proposals.mixture=mixture as Digit[];
   byPosition[position].push({drawId:target.drawId,actual,hits,proposals});
  }
  outcomes.push(...pending);
 }
 return {byPosition,drawCount:targetDraws.length,trainingCount:Math.max(0,draws.length-targetDraws.length)};
}
export default function NextDrawPoolsPanel({draws,sourceVerified,snapshotSha256}:{draws:PoolDraw[];sourceVerified:boolean;snapshotSha256?:string}){
 const [poolSize,setPoolSize]=useState(3),[budget,setBudget]=useState(5),[showEvidence,setShowEvidence]=useState(false),[showResults,setShowResults]=useState(false),[showMotors,setShowMotors]=useState(false),[showV2,setShowV2]=useState(false),[showV3,setShowV3]=useState(false),[showR3Motor,setShowR3Motor]=useState(false),[showV4,setShowV4]=useState(false);
 const [ictReport,setIctReport]=useState<any>(null),[ictError,setIctError]=useState("");
 const sorted=useMemo(()=>[...draws].sort((a,b)=>a.drawId-b.drawId),[draws]);
 const latest=sorted.at(-1);
 const v4Report=useMemo(()=>buildV4Report(sorted,poolSize,budget),[sorted,poolSize,budget]);
 const adaptive=useMemo(()=>POSITIONS.map(position=>buildAdaptiveSelection(
  sorted.map(draw=>draw.digits[position] as Digit),position,poolSize,[budget],undefined
 )),[sorted,poolSize,budget]);
 const evidence=useMemo(()=>buildRecentEvidence(sorted,poolSize,budget),[sorted,poolSize,budget]);
 useEffect(()=>{let live=true;fetch("./research-data/prospective-evaluation.json",{cache:"no-store"}).then(r=>{if(!r.ok)throw new Error("Informe ICT no publicado");return r.json();}).then(payload=>{if(live){const report=payload.result??payload;const p=report.performance??report.result?.performance;if(p?.characterization?.method!=="tris-ict-positional-density-v1")throw new Error("El informe no contiene detalle granular compatible con ICT");setIctReport(p.characterization);setIctError("");}}).catch(e=>{if(live)setIctError(e instanceof Error?e.message:"No se pudo cargar ICT");});return()=>{live=false};},[]);
 const ictRows=Array.isArray(ictReport?.byContest)?ictReport.byContest:[];
 const validRows=ictRows.filter((r:any)=>Array.isArray(r.hitsByProposal)&&r.hitsByProposal.every((h:any)=>Number.isInteger(h)&&h>=0&&h<=5));
 const proposalCount=validRows.reduce((n:number,r:any)=>n+r.hitsByProposal.length,0);
 const hitCount=validRows.reduce((n:number,r:any)=>n+r.hitsByProposal.reduce((a:number,b:number)=>a+b,0),0);
 const ict=proposalCount?100*hitCount/(5*proposalCount):null;
 const contained=validRows.reduce((n:number,r:any)=>n+r.hitsByProposal.filter((h:number)=>h===5).length,0);
 const pending=Number(ictReport?.summary?.pendingProposals??0);
 const expected=ictReport?.summary?.expectedRandomICTPercent;
 const proposed=adaptive.map(result=>result.metaBudgets.find(b=>b.size===budget)?.digits??[]);
 const guide=proposed.map(pool=>pool[0]??"—").join("");
 return <section className="flex h-full min-h-0 flex-col gap-3 overflow-hidden rounded-2xl border border-cyan-800/50 bg-slate-900/50 p-3 md:p-4">
  <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
   <div className="min-w-0"><div className="text-[9px] font-black uppercase tracking-[.2em] text-cyan-300">TRIS · herramientas especializadas</div><h2 className="text-lg font-black leading-tight text-white">Centro de análisis y estrategias</h2><p className="text-[10px] text-slate-500">Sorteo de referencia #{latest?.drawId??"—"} · {sorted.length.toLocaleString("es-MX")} sorteos históricos</p></div>
   <div className="flex flex-wrap items-center gap-2">
    <label className="text-[10px] text-slate-300">Pool <select value={poolSize} onChange={e=>setPoolSize(Number(e.target.value))} className="ml-1 rounded border border-slate-700 bg-slate-950 px-2 py-1">{Array.from({length:9},(_,i)=>i+2).map(n=><option key={n} value={n}>{n}</option>)}</select></label>
    <label className="text-[10px] text-slate-300">Candidatos <select value={budget} onChange={e=>setBudget(Number(e.target.value))} className="ml-1 rounded border border-slate-700 bg-slate-950 px-2 py-1">{Array.from({length:9},(_,i)=>i+2).map(n=><option key={n} value={n}>{n}</option>)}</select></label>
   </div>
  </header>
  <div className="grid shrink-0 gap-2 sm:grid-cols-2 lg:grid-cols-3">
   <button onClick={()=>setShowV4(true)} className="rounded-xl border border-fuchsia-700/70 bg-fuchsia-950/30 p-3 text-left text-xs font-bold text-fuchsia-100 hover:bg-fuchsia-950/50"><span className="block text-sm">Algoritmo V4 ↗</span><span className="mt-1 block text-[10px] font-normal text-slate-400">Configuración activa R1–R5 y validación walk-forward.</span></button>
   <button onClick={()=>setShowV3(true)} className="rounded-xl border border-emerald-700/70 bg-emerald-950/30 p-3 text-left text-xs font-bold text-emerald-100 hover:bg-emerald-950/50"><span className="block text-sm">Algoritmo V3 ↗</span><span className="mt-1 block text-[10px] font-normal text-slate-400">Consulta y comparación de la versión anterior.</span></button>
   <button onClick={()=>setShowV2(true)} className="rounded-xl border border-violet-700/70 bg-violet-950/30 p-3 text-left text-xs font-bold text-violet-100 hover:bg-violet-950/50"><span className="block text-sm">Algoritmo V2 ↗</span><span className="mt-1 block text-[10px] font-normal text-slate-400">Consulta de la arquitectura V2.</span></button>
   <button onClick={()=>setShowR3Motor(true)} className="rounded-xl border border-cyan-700/70 bg-cyan-950/30 p-3 text-left text-xs font-bold text-cyan-100 hover:bg-cyan-950/50"><span className="block text-sm">Laboratorio R3 ↗</span><span className="mt-1 block text-[10px] font-normal text-slate-400">Experimentos y evaluación específica de R3.</span></button>
   <button onClick={()=>setShowMotors(true)} className="rounded-xl border border-amber-700/70 bg-amber-950/30 p-3 text-left text-xs font-bold text-amber-100 hover:bg-amber-950/50"><span className="block text-sm">Estrategia Motores ↗</span><span className="mt-1 block text-[10px] font-normal text-slate-400">Exploración de motores y estrategias.</span></button>
   <button onClick={()=>setShowEvidence(true)} className="rounded-xl border border-emerald-700/70 bg-emerald-950/30 p-3 text-left text-xs font-bold text-emerald-100 hover:bg-emerald-950/50"><span className="block text-sm">Evidencia · 20 sorteos ↗</span><span className="mt-1 block text-[10px] font-normal text-slate-400">Auditoría cronológica de propuestas.</span></button>
   <button onClick={()=>setShowResults(true)} className="rounded-xl border border-slate-700 bg-slate-950/60 p-3 text-left text-xs font-bold text-slate-100 hover:bg-slate-900"><span className="block text-sm">Tabla de resultados ↗</span><span className="mt-1 block text-[10px] font-normal text-slate-400">Detalle por sorteo, modelo y posición.</span></button>
  </div>
  <footer className="mt-auto flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2 text-[9px] text-slate-500"><span className={sourceVerified?"text-emerald-300":"text-amber-300"}>{sourceVerified?"Fuente canónica verificada":"Fuente no verificada · salida provisional"}</span><span>SHA-256 {snapshotSha256?snapshotSha256.slice(0,16):"no disponible"}</span><span>Herramientas independientes · sin duplicar la página principal</span></footer>
  {showResults&&<div className="fixed inset-0 z-[225] flex items-center justify-center bg-[#030712]/95 p-3 md:p-6"><div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-cyan-800/60 bg-slate-950 shadow-2xl"><header className="flex shrink-0 items-center justify-between border-b border-slate-800 p-3"><div><div className="text-[9px] uppercase tracking-widest text-cyan-300">Evaluación histórica del modelo</div><h3 className="text-base font-black text-white">Resultados de propuestas · últimos {evidence.drawCount} sorteos</h3><p className="text-[10px] text-slate-400">Reconstrucción sin fuga de información · pool {poolSize} · {budget} candidatos por posición</p></div><button onClick={()=>setShowResults(false)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs">Cerrar ×</button></header><div className="min-h-0 flex-1 overflow-auto p-3"><p className="mb-3 text-[10px] text-slate-400">Cada fila representa un modelo aplicado a un sorteo. Se muestran los cinco conjuntos candidatos; dentro de cada posición se resalta el dígito ganador real y se indica explícitamente INCLUIDO o FUERA. El resumen final cuenta posiciones incluidas. Los aciertos son coincidencias posicionales; no equivalen a acertar el premio completo.</p><table className="w-full min-w-[980px] text-[10px]"><thead className="sticky top-0 bg-slate-900"><tr className="text-cyan-200"><th className="p-2 text-left">Concurso</th><th className="p-2 text-left">Modelo</th>{POSITIONS.map(p=><th key={p} className="p-2 text-left">Propuesta R{p+1}</th>)}<th className="p-2">Resultado</th><th className="p-2">Aciertos</th></tr></thead><tbody>{[...sorted].filter(d=>evidence.byPosition[0].some(r=>r.drawId===d.drawId)).reverse().flatMap(draw=>[...KINDS,"mixture"].map(kind=>{const rows=evidence.byPosition.map(positionRows=>positionRows.find(r=>r.drawId===draw.drawId));const hits=rows.filter(r=>r?.hits[kind]).length;return <tr key={draw.drawId+"-"+kind} className="border-t border-slate-800/80 hover:bg-slate-900/60"><td className="p-2 font-mono text-slate-300">#{draw.drawId}</td><td className="p-2 font-semibold text-cyan-100">{LABELS[kind]}</td>{POSITIONS.map(p=><td key={p} className="p-2 font-mono text-slate-300"><div>{(rows[p]?.proposals[kind]??[]).map((digit,i)=><span key={i} className={digit===rows[p]?.actual ? "rounded bg-emerald-900/60 px-0.5 font-black text-emerald-200" : ""}>{digit}{i<(rows[p]?.proposals[kind]?.length??0)-1?" · ":""}</span>)||"—"}</div><div className="mt-1 flex items-center gap-1 border-t border-slate-800 pt-1 text-[9px]"><span className="text-slate-500">Real: {rows[p]?.actual}</span><span className={(rows[p]?.hits[kind]??false)?"font-bold text-emerald-300":"text-slate-600"}>{(rows[p]?.hits[kind]??false)?"✓ INCLUIDO":"× FUERA"}</span></div></td>)}<td className="p-2 font-mono font-black text-white">{draw.digits.join("")}</td><td className="p-2 text-center font-bold"><span className={hits===5?"text-emerald-300":hits>0?"text-amber-200":"text-slate-500"}>{hits}/5</span></td></tr>}))}</tbody></table></div><footer className="shrink-0 border-t border-slate-800 px-3 py-2 text-[9px] text-slate-500">Modelos: Adaptativa, Continuidad, Transición, Equilibrio, Consenso 14 pools y Mezcla meta-adaptativa · resultados calculados solo con sorteos previos al evaluado</footer></div></div>}
  {showEvidence&&<div className="fixed inset-0 z-[220] flex items-center justify-center bg-[#030712]/95 p-3 md:p-6"><div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-emerald-800/60 bg-slate-950 shadow-2xl"><header className="flex shrink-0 items-center justify-between border-b border-slate-800 p-3"><div><div className="text-[9px] uppercase tracking-widest text-emerald-300">Auditoría de propuestas</div><h3 className="text-base font-black text-white">Últimos {evidence.drawCount} sorteos · reconstrucción cronológica</h3></div><button onClick={()=>setShowEvidence(false)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs">Cerrar ×</button></header><div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
   <p className="text-[10px] text-slate-400">Cada ganador se contrasta contra los candidatos calculados usando exclusivamente sorteos anteriores. Es evidencia retrospectiva reconstruida, no un registro prospectivo congelado.</p>
   {evidence.byPosition.map((rows,p)=><article key={p} className="rounded-lg border border-slate-800 bg-slate-900/50 p-2"><h4 className="mb-2 text-xs font-bold text-emerald-200">R{p+1} · {rows.length} sorteos</h4><div className="grid gap-1 sm:grid-cols-3 lg:grid-cols-6">{[...KINDS,"mixture"].map(kind=>{const hits=rows.filter(row=>row.hits[kind]).length;const rate=rows.length?100*hits/rows.length:0;return <div key={kind} className="rounded bg-slate-950 p-2"><div className="text-[9px] text-slate-300">{LABELS[kind]}</div><div className="text-sm font-black text-emerald-200">{hits}/{rows.length}</div><div className="text-[9px] text-slate-500">{rate.toFixed(1)}%</div></div>})}</div><div className="mt-2 overflow-x-auto"><table className="w-full min-w-[520px] text-[9px]"><thead><tr className="text-slate-500"><th className="p-1 text-left">Concurso</th><th className="p-1">Ganador</th>{[...KINDS,"mixture"].map(k=><th key={k} className="p-1">{LABELS[k]}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.drawId} className="border-t border-slate-800/70 text-center"><td className="p-1 text-left text-slate-400">#{row.drawId}</td><td className="p-1 font-mono font-bold text-white">{row.actual}</td>{[...KINDS,"mixture"].map(k=><td key={k} className="p-1">{row.hits[k]?<span className="text-emerald-300">✓</span>:<span className="text-slate-700">·</span>}</td>)}</tr>)}</tbody></table></div></article>)}
   <p className="text-[9px] text-amber-200/70">La mezcla meta-adaptativa solo aprende de resultados anteriores; el primer concurso no dispone de historial previo de aprendizaje. No interpretar estas tasas como probabilidades futuras.</p>
  </div></div></div>}
 {showMotors&&<MotorsStrategyPanel draws={sorted} sourceVerified={sourceVerified} snapshotSha256={snapshotSha256} onClose={()=>setShowMotors(false)}/>}
 {showV2&&<HybridV2Panel draws={sorted} poolSize={poolSize} budget={budget} onClose={()=>setShowV2(false)}/>}
 {showV3&&<HybridV3Panel draws={sorted} poolSize={poolSize} budget={budget} onClose={()=>setShowV3(false)}/>}
 {showV4&&<HybridV4Panel draws={sorted} poolSize={poolSize} budget={budget} onClose={()=>setShowV4(false)}/>}
 {showR3Motor&&<R3MotorExperimentPanel draws={sorted} sourceVerified={sourceVerified} snapshotSha256={snapshotSha256} onClose={()=>setShowR3Motor(false)}/>}
 </section>;
}
