import React,{useEffect,useState} from "react";
import {loadCanonicalTrisDataset} from "./research/load-canonical-tris";
import {buildInaMemoryState} from "./research/ina-memory-state";
import InaMemoryPanel from "./InaMemoryPanel";
import InaProspectivePanel from "./InaProspectivePanel";
import type {ResearchOutput} from "./research/ina-contracts";
import type {InaMemoryKnowledge} from "./research/ina-memory-state";

export default function InaMemoryResearchView({phase,onClose}:{phase:3|4;onClose:()=>void}){
 const [output,setOutput]=useState<ResearchOutput<InaMemoryKnowledge>|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState<string|null>(null);
 const [source,setSource]=useState<string|null>(null);
 const [cutoff,setCutoff]=useState<number|null>(null);
 useEffect(()=>{let active=true;
  loadCanonicalTrisDataset().then(dataset=>{
   const result=buildInaMemoryState(dataset.ina.context);
   if(active){setOutput(result);setSource(dataset.source);setCutoff(dataset.manifest.latestDrawId);setLoading(false);}
  }).catch(e=>{if(active){setError(e instanceof Error?e.message:String(e));setLoading(false);}});
  return()=>{active=false};
 },[]);
 return <div className="fixed inset-0 z-[150] overflow-y-auto bg-[#050912]/95 p-3 md:p-6">
  <div className="mx-auto max-w-7xl rounded-2xl border border-cyan-800/60 bg-slate-950 shadow-2xl">
   <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950 p-4">
    <div><div className="text-[10px] uppercase tracking-[.2em] text-cyan-300">Checkpoint INA · Fases 3–4</div><h1 className="text-xl font-black text-white">{phase===3?"Memoria de señales y ciclos prospectivos":"Memoria posicional y contextual"}</h1><p className="mt-1 text-xs text-slate-400">Panel independiente · datos canónicos compartidos · sin alterar ledger ni pronósticos</p></div>
    <button onClick={onClose} className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800">← Volver al centro</button>
   </header>
   <div className="space-y-5 p-4 md:p-6">
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4"><div className="rounded-xl border border-slate-800 p-3"><div className="text-xs text-slate-500">Estado de carga</div><b className={loading?"text-amber-300":error?"text-rose-300":"text-emerald-300"}>{loading?"Cargando histórico":error?"Error de carga":"Histórico conectado"}</b></div><div className="rounded-xl border border-slate-800 p-3"><div className="text-xs text-slate-500">Corte canónico</div><b>{cutoff??"—"}</b></div><div className="rounded-xl border border-slate-800 p-3"><div className="text-xs text-slate-500">Fuente</div><b>{source??"—"}</b></div><div className="rounded-xl border border-slate-800 p-3"><div className="text-xs text-slate-500">Alcance</div><b>Descriptivo / prospectivo</b></div></div>
    {loading&&<div className="rounded-xl border border-cyan-900 bg-cyan-950/20 p-5 text-sm text-cyan-200">Conectando memoria al contexto INA canónico…</div>}
    {error&&<div className="rounded-xl border border-rose-900 bg-rose-950/30 p-4 text-sm text-rose-200">No se pudo cargar la memoria canónica: {error}</div>}
    {phase===3&&<section className="rounded-xl border border-cyan-900/60 bg-slate-900/40 p-4"><h2 className="mb-3 text-lg font-bold text-cyan-200">Ciclos prospectivos · ledger congelado</h2><InaProspectivePanel/></section>}
    {phase===4&&<section className="rounded-xl border border-cyan-900/60 bg-slate-900/40 p-4"><h2 className="mb-3 text-lg font-bold text-cyan-200">Memoria posicional y contextual</h2><InaMemoryPanel output={output}/></section>}
    {phase===3&&!loading&&!error&&<section className="rounded-xl border border-cyan-900/60 bg-slate-900/40 p-4"><h2 className="mb-3 text-lg font-bold text-cyan-200">Memoria posicional contextual · soporte integrado</h2><InaMemoryPanel output={output}/></section>}
    <div className="rounded-xl border border-slate-800 p-3 text-xs text-slate-500">Nota metodológica: la memoria se calcula desde el contexto validado de la carga canónica. Es descriptiva y no modifica pools, selección de números ni pronósticos. La comparación prospectiva es un informe de resultados congelados; no constituye demostración de ventaja.</div>
   </div>
  </div>
 </div>;
}