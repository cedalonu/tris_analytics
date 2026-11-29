import React,{useEffect,useMemo,useRef,useState} from "react";
import {importTrisCsv} from "./research/data-adapter";
import type {CrossSignalReport} from "./research/cross-signal-concordance";
import type {Draw} from "./research-core";
const SOURCE="https://raw.githubusercontent.com/cedalonu/tris_analytics/research-core-v1/data/canonical/Tris.csv";
const label=(p:number,d:number)=>"R"+(p+1)+" · "+d;
const cls=(state:string)=>state==="multi-family"?"border-emerald-700 bg-emerald-950/60 text-emerald-200":state==="conflicting"?"border-rose-700 bg-rose-950/50 text-rose-200":state==="single-family"?"border-amber-700 bg-amber-950/40 text-amber-200":"border-slate-800 bg-slate-950/40 text-slate-500";
export default function CrossSignalConcordanceView({onClose}:{onClose:()=>void}){
 const [report,setReport]=useState<CrossSignalReport|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(false),[digest,setDigest]=useState(""),[sourceMeta,setSourceMeta]=useState("");
 const [status,setStatus]=useState("Esperando carga"),[filter,setFilter]=useState("all"),[selected,setSelected]=useState<string|null>(null);
 const workerRef=useRef<Worker|null>(null);
 useEffect(()=>()=>{workerRef.current?.terminate();workerRef.current=null;},[]);
 async function load(){
  workerRef.current?.terminate();workerRef.current=null;setLoading(true);setError("");setReport(null);setStatus("Descargando CSV canónico…");
  try{const response=await fetch(SOURCE,{cache:"no-store"});if(!response.ok)throw new Error("No se pudo descargar el CSV canónico (HTTP "+response.status+").");
   const csv=await response.text();setStatus("Validando estructura y continuidad…");const parsed=importTrisCsv(csv);
   if(parsed.validation.errors.length)throw new Error("CSV inválido: "+parsed.validation.errors.slice(0,4).join(" · "));
   const gaps=parsed.validation.warnings.filter(w=>w.startsWith("draw gap "));
   if(gaps.length)throw new Error("Se detuvo por discontinuidades: "+gaps.slice(0,4).join(" · "));
   const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(csv)),hex=Array.from(new Uint8Array(hash)).map(b=>b.toString(16).padStart(2,"0")).join("");
   const rows=parsed.validation.valid;if(rows.length<35)throw new Error("Histórico insuficiente: se requieren al menos 35 concursos.");
   setDigest(hex);setSourceMeta("CSV validado · "+rows.length.toLocaleString("es-MX")+" concursos · #"+rows[0].drawId+"–#"+rows.at(-1)!.drawId);
   setStatus("Analizando cinco familias en hilo de fondo…");
   const worker=new Worker(new URL("./research/cross-signal-concordance.worker.ts",import.meta.url),{type:"module"});workerRef.current=worker;
   worker.onmessage=(event:MessageEvent<{ok:boolean;result?:CrossSignalReport;error?:string}>)=>{
    worker.terminate();if(workerRef.current===worker)workerRef.current=null;
    if(event.data.ok&&event.data.result){setReport(event.data.result);setStatus("Análisis completado");}
    else{setError(event.data.error||"El worker devolvió un error.");setStatus("Análisis fallido");setLoading(false);}
   };
   worker.onerror=()=>{worker.terminate();if(workerRef.current===worker)workerRef.current=null;setError("Falló el worker de análisis. La interfaz permanece activa; vuelve a intentar.");setStatus("Análisis fallido");setLoading(false);};
   worker.postMessage({draws:rows as Draw[]});
  }catch(e){setError(e instanceof Error?e.message:"Error desconocido al cargar el histórico.");setStatus("Carga fallida");setLoading(false);}
 }
 useEffect(()=>{void load();},[]);
 useEffect(()=>{if(report||error)setLoading(false);},[report,error]);
 const counts=useMemo(()=>report?report.records.reduce((acc,r)=>{acc[r.concordance]++;return acc;},{"multi-family":0,"single-family":0,conflicting:0,"no-screened-signal":0} as Record<string,number>):null,[report]);
 const chosen=report?.records.find(r=>label(r.position,r.digit)===selected);
 return <section className="mt-5 space-y-4 rounded-2xl border border-cyan-900/60 bg-slate-900/70 p-4 md:p-5">
  <header className="flex flex-wrap items-start justify-between gap-3"><div><div className="text-[10px] uppercase tracking-[.2em] text-cyan-300">Fase 6 · evaluación integral</div><h2 className="mt-1 text-xl font-bold">Concordancia entre familias de señal</h2><p className="mt-1 text-sm text-slate-400">Cruza cinco familias descriptivas para 50 objetivos posición-dígito. No promedia señales ni las trata como confirmaciones independientes.</p></div><button onClick={()=>{workerRef.current?.terminate();workerRef.current=null;onClose();}} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300">Cerrar fase</button></header>
  <div className="flex flex-wrap gap-2"><button onClick={()=>void load()} disabled={loading} className="rounded-lg border border-cyan-700 bg-cyan-950/40 px-3 py-2 text-xs text-cyan-200">{loading?status:"Actualizar histórico canónico"}</button><span className="rounded-lg border border-slate-800 px-3 py-2 text-xs text-slate-400">{sourceMeta||"Fuente: CSV canónico de research-core-v1"}</span></div>
  {loading&&<div className="rounded-lg border border-cyan-900/50 bg-cyan-950/20 p-2 text-xs text-cyan-200">{status}<p className="mt-1 text-slate-400">El cálculo pesado se ejecuta en un worker separado. Puedes seguir usando el resto de la página.</p></div>}
  {error&&<div className="rounded-xl border border-rose-800 bg-rose-950/30 p-3 text-sm text-rose-200">{error}<p className="mt-1 text-xs text-slate-400">No se muestran resultados de respaldo ni datos sintéticos.</p></div>}
  {report&&<>
   <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{Object.entries(counts??{}).map(([k,v])=><div key={k} className="rounded-xl border border-slate-800 bg-slate-950/50 p-3"><div className="text-[10px] text-slate-500">{k==="multi-family"?"Multi-familia":k==="single-family"?"Una familia":k==="conflicting"?"Contradicción":"Sin filtro positivo"}</div><b className="text-2xl">{v}</b></div>)}</div>
   <div className="rounded-xl border border-slate-800 p-3"><h3 className="text-sm font-semibold">Mapa de concordancia posicional (R1–R5 × 0–9)</h3><p className="mt-1 text-xs text-slate-500">Cada celda muestra cuántas familias superaron filtros descriptivos. Selecciona para abrir detalle. La concordancia puede ser dependiente y exploratoria.</p>
   <div className="mt-3 flex flex-wrap gap-2">{[["all","Todas"],["multi-family","Multi-familia"],["single-family","Una familia"],["conflicting","Contradicción"],["no-screened-signal","Sin señal"]].map(([v,t])=><button key={v} onClick={()=>setFilter(v)} className={"rounded-lg border px-2 py-1 text-[10px] "+(filter===v?"border-cyan-600 text-cyan-200":"border-slate-700 text-slate-500")}>{t}</button>)}</div>
   <div className="mt-3 grid grid-cols-[32px_repeat(10,minmax(0,1fr))] gap-1"><div/>{Array.from({length:10},(_,d)=><div key={d} className="text-center text-[10px] text-slate-500">{d}</div>)}
   {Array.from({length:5},(_,p)=><React.Fragment key={p}><div className="flex items-center justify-center text-xs text-cyan-300">R{p+1}</div>{Array.from({length:10},(_,d)=>{const r=report.records.find(x=>x.position===p&&x.digit===d)!;const visible=filter==="all"||r.concordance===filter;return <button key={d} onClick={()=>setSelected(label(p,d))} title={label(p,d)+" · "+r.familyCount+" familia(s) · "+r.concordance} className={"min-w-0 rounded-md border p-1 text-center text-[10px] "+cls(r.concordance)+" "+(visible?"":"opacity-20")+" "+(selected===label(p,d)?"ring-2 ring-cyan-400":"")}><span className="block font-bold">{d}</span><span>{r.familyCount}/5</span></button>})}</React.Fragment>)}</div></div>
   <div className="rounded-xl border border-slate-800 p-3"><h3 className="text-sm font-semibold">Marcadores por familia</h3><div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">{Object.entries(report.familyCounts).map(([f,n])=><div key={f} className="rounded-lg bg-slate-950/50 p-2"><div className="text-[10px] text-slate-400">{f}</div><b>{n}</b><div className="mt-1 h-1 rounded bg-slate-800"><div className="h-1 rounded bg-cyan-600" style={{width:Math.min(100,n/50*100)+"%"}}/></div></div>)}</div></div>
   {chosen&&<div className="rounded-xl border border-cyan-900/50 bg-cyan-950/10 p-3"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">{label(chosen.position,chosen.digit)} · {chosen.concordance}</h3><span className="text-xs text-slate-500">Familias={chosen.familyCount} · ausencia actual={chosen.currentAbsence}</span></div><p className="mt-1 text-sm text-slate-400">{chosen.interpretation}</p>{chosen.conflictNotes.map((x,i)=><p key={i} className="mt-1 text-xs text-rose-300">Contradicción: {x}</p>)}<ul className="mt-2 space-y-1 text-xs">{chosen.families.map((m,i)=><li key={i} className="rounded bg-slate-950/50 p-2"><b>{m.family}</b> · {m.strength} · soporte {m.support}<div className="text-slate-400">{m.detail}</div></li>)}{!chosen.families.length&&<p className="text-xs text-slate-500">Ninguna familia cruzó sus filtros en este objetivo.</p>}</ul></div>}
   <div className="rounded-xl border border-amber-900/50 bg-amber-950/20 p-3"><h3 className="text-xs font-bold text-amber-200">Separación temporal — todavía no confirmatoria</h3><p className="mt-1 text-xs text-slate-400">Los filtros temporal y contextual son all-history exploratorios; no se usan aquí como validación independiente. El siguiente paso es comparar concordancia observada con el nulo y evaluar sobre ledger prospectivo congelado.</p><div className="mt-2 text-xs text-slate-300">Bloques declarados: discovery {report.discoveryValidationHoldout.discovery} · validation {report.discoveryValidationHoldout.validation} · holdout {report.discoveryValidationHoldout.holdout}</div></div>
   <details className="rounded-xl border border-slate-800 p-3"><summary className="cursor-pointer text-xs font-semibold">Procedencia y huella SHA-256</summary><p className="mt-2 break-all text-[10px] text-slate-500">{digest}</p><p className="mt-1 text-[10px] text-slate-500">La huella corresponde al CSV descargado en esta sesión de carga.</p></details>
  </>}
 </section>;
}
