import React,{useMemo,useState} from "react";
import {buildResearchPool,type ResearchPoolMethod} from "./research-core";
import {calculateLegacyPools} from "./research/legacy-pool-engine";
import {buildIntegratedPosition} from "./research/contour-equilibrium-integration";
import {buildAdaptiveSelection} from "./research/adaptive-selection-engine";

type PoolDraw={drawId:number;date?:string;digits:number[]};
type MethodKey=ResearchPoolMethod;
type LegacyPoolKey="final"|"p2"|"p3"|"p4"|"p5"|"p6"|"p7";
const METHODS:{id:MethodKey;name:string;detail:string}[]=[
{id:"frequency",name:"Frecuencia histórica",detail:"Ranking por conteo de todo el histórico previo"},
{id:"long-absence",name:"Ausencia larga",detail:"Prioriza dígitos con más concursos sin aparecer"},
{id:"short-absence",name:"Ausencia corta",detail:"Prioriza dígitos vistos más recientemente"},
{id:"balanced",name:"Estabilidad estructural",detail:"Premia tasas consistentes entre dos ventanas consecutivas"},
{id:"recent-frequency",name:"Impulso reciente",detail:"Detecta aumentos o descensos frente a la ventana anterior"},
{id:"balanced-80-20",name:"Vencimiento de ciclo",detail:"Compara la ausencia actual con el intervalo medio propio del dígito"},
{id:"balanced-70-30",name:"Regularidad de ciclo",detail:"Favorece ciclos repetitivos y cercanía al intervalo esperado"}];
const LEGACY_POOLS:{id:LegacyPoolKey;name:string;detail:string}[]=[
{id:"final",name:"Final",detail:"Consenso dinámico de los pools históricos"},
{id:"p2",name:"Pool2 HOT",detail:"Frecuencia + co-ocurrencia"},
{id:"p3",name:"Pool3 REVERSIÓN",detail:"Gap inteligente y score base"},
{id:"p4",name:"Pool4 CO-OCURRENCIA",detail:"Co-ocurrencia con el sorteo previo"},
{id:"p5",name:"Pool5 CICLOS",detail:"Ciclos y patrones de frecuencia ponderada"},
{id:"p6",name:"Pool6 MATRIZ",detail:"Matriz probabilística y co-ocurrencias"},
{id:"p7",name:"Pool7 FILAS MEDIAS",detail:"Consolidación de filas medias"}];
export default function NextDrawPoolsPanel({draws,sourceVerified,snapshotSha256}:{draws:PoolDraw[];sourceVerified:boolean;snapshotSha256?:string}){
 const [poolSize,setPoolSize]=useState(3),[windowSize,setWindowSize]=useState(150);
 const sorted=useMemo(()=>[...draws].sort((a,b)=>a.drawId-b.drawId),[draws]),latest=sorted.at(-1);
 const methods=useMemo(()=>METHODS.map(method=>{
  const positions=Array.from({length:5},(_,position)=>{
   const history=sorted.map(draw=>draw.digits[position]);
   return buildResearchPool(history as (0|1|2|3|4|5|6|7|8|9)[],method.id,poolSize,windowSize);
  });
  return {...method,positions};
 }),[sorted,poolSize,windowSize]);
 const legacyPools=useMemo(()=>LEGACY_POOLS.map(pool=>{
  const positions=Array.from({length:5},(_,position)=>{
   const history=sorted.map(draw=>({win:[draw.digits[position]]}));
   return calculateLegacyPools(history,poolSize)[pool.id];
  });
  return {...pool,positions};
 }),[sorted,poolSize]);
 const integratedPositions=useMemo(()=>Array.from({length:5},(_,position)=>
  buildIntegratedPosition(sorted.map(draw=>draw.digits[position]) as (0|1|2|3|4|5|6|7|8|9)[],position as 0|1|2|3|4,poolSize)
 ),[sorted,poolSize]);
 const adaptivePositions=useMemo(()=>Array.from({length:5},(_,position)=>
  buildAdaptiveSelection(sorted.map(draw=>draw.digits[position]) as (0|1|2|3|4|5|6|7|8|9)[],position as 0|1|2|3|4,poolSize,[2,3,5,8,10])
 ),[sorted,poolSize]);
 return <section className="space-y-4 rounded-2xl border border-cyan-800/50 bg-slate-900/50 p-4 md:p-5">
  <header className="flex flex-wrap items-start justify-between gap-3"><div><div className="text-[10px] font-black uppercase tracking-[.2em] text-cyan-300">Dashboard principal · módulo 01</div><h2 className="mt-1 text-2xl font-bold text-white">Próximo sorteo</h2><p className="mt-1 text-sm text-slate-400">14 salidas posicionales: 7 métodos deterministas + 7 pools históricos</p></div>
   <div className="rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-right"><div className="text-[10px] uppercase tracking-wider text-slate-500">Concurso objetivo</div><div className="text-xl font-black text-cyan-200">{latest?"#"+(latest.drawId+1):"—"}</div><div className="text-[10px] text-slate-500">Corte histórico {latest?"#"+latest.drawId:"no disponible"}</div></div>
  </header>
  <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
   <label className="text-xs text-slate-300">Dígitos por salida <select value={poolSize} onChange={e=>setPoolSize(Number(e.target.value))} className="ml-2 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5">{Array.from({length:9},(_,i)=>i+2).map(n=><option key={n} value={n}>{n}</option>)}</select></label>
   <label className="text-xs text-slate-300">Ventana de métodos <select value={windowSize} onChange={e=>setWindowSize(Number(e.target.value))} className="ml-2 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5">{[50,100,150,200,500].map(n=><option key={n} value={n}>{n} sorteos</option>)}</select></label>
   <div className={sourceVerified?"ml-auto text-[10px] text-emerald-300":"ml-auto text-[10px] text-amber-300"}>{sourceVerified?"Fuente canónica verificada":"Fuente no verificada · salidas provisionales"}</div>
  </div>
  <section className="space-y-3">
   <div><h3 className="text-sm font-bold text-cyan-200">Pools 1–7 · métodos deterministas</h3><p className="text-[10px] text-slate-500">Cada método calcula un conjunto de dígitos para R1–R5 usando exclusivamente el histórico anterior al concurso objetivo.</p></div>
   <div className="grid gap-3 xl:grid-cols-2">{methods.map((method,index)=><article key={method.id} title={`Pool ${index+1} · ${method.name}: ${method.detail}`} className="rounded-xl border border-cyan-900/50 bg-slate-950/70 p-3 md:p-4">
    <div className="flex flex-wrap items-start justify-between gap-2"><div><div className="text-[10px] font-bold uppercase tracking-wider text-cyan-400">Pool {index+1}</div><h4 className="mt-1 font-bold text-slate-100">Pool {index+1}</h4><p className="mt-1 text-[11px] text-slate-400">Referencia: {method.name}</p><p className="mt-1 text-[11px] text-slate-500">{method.detail}</p></div><span className="rounded-full border border-slate-700 px-2 py-1 text-[10px] text-slate-400">{poolSize} dígitos × 5 posiciones</span></div>
    <div className="mt-3 grid grid-cols-5 gap-1.5">{method.positions.map((digits,position)=><div key={position} className="min-w-0 rounded-lg border border-slate-800 bg-slate-900/80 p-2"><div className="mb-2 text-center text-[10px] font-bold text-cyan-300">R{position+1}</div><div className="flex flex-wrap justify-center gap-1">{digits.map(digit=><span key={digit} className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-cyan-500/30 bg-cyan-500/10 font-mono text-xs font-bold text-cyan-100">{digit}</span>)}</div></div>)}</div>
   </article>)}</div>
  </section>
  <section className="space-y-3">
   <div><h3 className="text-sm font-bold text-violet-200">Pools 8–14 · motores históricos</h3><p className="text-[10px] text-slate-500">Final y Pool2–Pool7 conservan su motor legado; no se sustituyen por los métodos nuevos.</p></div>
   <div className="grid gap-3 xl:grid-cols-2">{legacyPools.map((pool,index)=><article key={pool.id} title={`Pool ${index+8} · ${pool.name}: ${pool.detail}`} className="rounded-xl border border-violet-900/50 bg-slate-950/70 p-3 md:p-4">
    <div className="flex flex-wrap items-start justify-between gap-2"><div><div className="text-[10px] font-bold uppercase tracking-wider text-violet-300">Pool {index+8}</div><h4 className="mt-1 font-bold text-slate-100">Pool {index+8}</h4><p className="mt-1 text-[11px] text-slate-400">Referencia: {pool.name}</p><p className="mt-1 text-[11px] text-slate-500">{pool.detail}</p></div><span className="rounded-full border border-slate-700 px-2 py-1 text-[10px] text-slate-400">{poolSize} dígitos × 5 posiciones</span></div>
    <div className="mt-3 grid grid-cols-5 gap-1.5">{pool.positions.map((digits,position)=><div key={position} className="min-w-0 rounded-lg border border-slate-800 bg-slate-900/80 p-2"><div className="mb-2 text-center text-[10px] font-bold text-violet-300">R{position+1}</div><div className="flex flex-wrap justify-center gap-1">{digits.map(digit=><span key={digit} className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-violet-500/30 bg-violet-500/10 font-mono text-xs font-bold text-violet-100">{digit}</span>)}</div></div>)}</div>
   </article>)}</div>
  </section>
  <section className="space-y-3 rounded-xl border border-emerald-900/50 bg-slate-950/70 p-3 md:p-4">
   <div><div className="text-[10px] font-black uppercase tracking-wider text-emerald-300">Capa experimental · integración multifactorial</div><h3 className="mt-1 text-sm font-bold text-emerald-100">Ranking combinado: 14 pools + Contorno Z + equilibrio</h3><p className="mt-1 text-[10px] text-slate-400">Los 14 pools originales se conservan. Esta capa combina su consenso con intensidad y movimiento Z, estabilidad de frecuencias y convergencia hacia la referencia histórica. El tamaño elegido arriba determina cuántos candidatos se destacan por posición.</p></div>
   <div className="grid gap-3 xl:grid-cols-2">{integratedPositions.map((result,position)=><article key={position} className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
    <div className="flex items-center justify-between gap-2"><h4 className="text-xs font-bold text-emerald-200">Posición R{position+1}</h4><span className="text-[9px] text-slate-500">Top {poolSize} de 10 · {result.historyCount} sorteos</span></div>
    <div className="mt-2 grid grid-cols-5 sm:grid-cols-10 gap-1">{result.ranking.map((row,index)=>{const selected=index<poolSize;const direction=row.contourDirection===null?"s/d":row.contourDirection>0.08?"↑":row.contourDirection< -0.08?"↓":"→";return <div key={row.digit} title={`Dígito ${row.digit} · pools ${row.poolVotes}/14 · Z ${row.contourLevel===null?"s/d":row.contourLevel.toFixed(2)} · tendencia Z ${direction} · equilibrio ${row.equilibriumBias.toFixed(2)} · estabilidad ${row.equilibriumStability.toFixed(2)} · convergencia ${row.equilibriumConvergence.toFixed(2)}`} className={selected?"rounded-md border border-emerald-400/60 bg-emerald-500/15 p-1 text-center":"rounded-md border border-slate-800 bg-slate-950/60 p-1 text-center opacity-70"}>
      <div className={selected?"text-base font-black text-emerald-100":"text-base font-bold text-slate-400"}>{row.digit}</div><div className="text-[8px] text-slate-500">#{index+1}</div><div className="text-[8px] text-emerald-300/80">Z {row.contourLevel===null?"—":row.contourLevel.toFixed(1)} {direction}</div>
     </div>})}</div>
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[9px] text-slate-500"><span>Votos: pools coincidentes / 14</span><span>Estab.: cercanía a referencia multiventana</span><span>Conv.: cambio de desviación respecto al histórico</span></div>
   </article>)}</div>
   <p className="text-[9px] text-amber-200/70">Experimental: este ranking todavía requiere validación walk-forward y contraste prospectivo. Las flechas Z describen dirección, no indican por sí solas que un dígito deba seleccionarse o descartarse.</p>
  </section>

  <section className="space-y-3 rounded-xl border border-amber-900/50 bg-slate-950/70 p-3 md:p-4">
   <div><div className="text-[10px] font-black uppercase tracking-wider text-amber-300">Motor adaptativo · experimental v1</div><h3 className="mt-1 text-sm font-bold text-amber-100">Propuestas por comportamiento de cada posición</h3><p className="mt-1 text-[10px] text-slate-400">El contexto modula la mezcla de señales; ningún contorno ni pool decide por sí solo. Las cinco propuestas son perspectivas comparables, no predicciones calibradas.</p></div>
   <div className="grid gap-3 xl:grid-cols-2">{adaptivePositions.map((result,position)=><article key={position} className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-xs font-bold text-amber-200">Posición R{position+1}</h4><span className="text-[9px] text-slate-500">Contexto: {result.context.regime} · confianza descriptiva: {result.context.confidence}</span></div>
    <div className="mt-2 grid gap-2">{result.proposals.map(proposal=><div key={proposal.kind} className="rounded-md border border-slate-800 bg-slate-950/70 p-2">
     <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-[10px] font-semibold text-slate-200">{proposal.label}</span><span className="text-[9px] text-slate-500">Top {poolSize}: {proposal.ranking.slice(0,poolSize).map(row=>row.digit).join(" · ")}</span></div>
     <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[9px] text-slate-500">{proposal.budgets.map(b=><span key={b.size}>N={b.size}: {b.digits.join("")}</span>)}</div>
    </div>)}</div>
    <div className="mt-2 rounded-md border border-amber-900/50 bg-amber-950/20 p-2">
     <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-[10px] font-semibold text-amber-200">Mezcla de las cinco estrategias</span><span className="text-[9px] text-slate-500">Ensamble uniforme inicial · sin memoria prospectiva</span></div>
     <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[9px] text-slate-400">{result.metaBudgets.map(b=><span key={b.size}>N={b.size}: {b.digits.join("")}</span>)}</div>
    </div>
   </article>)}</div>
   <p className="text-[9px] text-amber-200/70">La clasificación de régimen es descriptiva y provisional. La mezcla mostrada es uniforme mientras no se conecte evidencia prospectiva resuelta; el evaluador walk-forward estudia si el aprendizaje de pesos aporta cobertura adicional.</p>
  </section>
  <footer className="space-y-1 border-t border-slate-800 pt-3 text-[10px] text-slate-500"><p>Los métodos usan la ventana seleccionada. Los pools históricos conservan su regla original (frecuencia en 50 sorteos y co-ocurrencia en los 20 más recientes); sus parámetros no se sustituyen por la ventana de métodos.</p><p>{sorted.length} sorteos disponibles · {latest?.date??"Fecha no informada"} · {snapshotSha256?"SHA-256 "+snapshotSha256.slice(0,16):"Huella no disponible"}</p><p>Las 14 salidas son filtros descriptivos de dígitos, no probabilidades ni garantías de acierto. El próximo concurso usa exclusivamente el histórico anterior al corte mostrado.</p></footer>
 </section>;
}
