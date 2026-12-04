import React,{useEffect,useState} from "react";

type Draw={drawId:number;date?:string;digits:number[]};
type Row={drawId:number;result:string;actual:number[];rankings:number[][];candidates:number[][];hits:number};
type Cache={
 schemaVersion:number;poolSize:number;budget:number;latestDrawId:number;datasetCount:number;sourceSha256:string|null;
 latest:{drawId:number;digits:number[]};nextDraw:number;forecast:number[][];forecastRankings:number[][];
 correctedRecent:Row[];config:{window:number;priorStrength:number}[];
};
type Report={
 latest:{drawId:number;digits:number[]};nextDraw:number;forecast:number[][];forecastRankings:number[][];
 correctedRecent:Row[];evaluated:number;firstDraw:number;lastDraw:number;config:{window:number;priorStrength:number}[];
};
type WorkerResult={report:Report;cache:Cache;cacheStatus:"loaded"|"updated"|"initialized"};
const POSITIONS=[0,1,2,3,4];
// Debe coincidir con la configuración fija del worker. La caché no duplica esta configuración.
const V5_CONFIG=[
 {window:100,priorStrength:20},
 {window:100,priorStrength:50},
 {window:300,priorStrength:50},
 {window:1000,priorStrength:20},
 {window:100,priorStrength:5}
];
const CACHE_KEY="tris-v5-window-cache-v2-research";
const CACHE_STATUS:Record<string,string>={
 loaded:"Ventana guardada cargada · sin recalcular el histórico",
 updated:"Ventana actualizada · solo se procesaron los nuevos sorteos",
 initialized:"Ventana histórica inicializada y guardada"
};
let activeJob:{key:string;promise:Promise<WorkerResult>}|null=null;
function readCache():Cache|null{
 try{
  const raw=window.localStorage.getItem(CACHE_KEY);
  return raw?JSON.parse(raw) as Cache:null;
 }catch{return null;}
}
function reportFromCache(cache:Cache):Report{
 const recent=cache.correctedRecent;
 return {latest:cache.latest,nextDraw:cache.nextDraw,forecast:cache.forecast,forecastRankings:cache.forecastRankings,
  correctedRecent:recent,evaluated:recent.length,firstDraw:recent[0]?.drawId,lastDraw:recent.at(-1)?.drawId,config:V5_CONFIG};
}
function ensureV5Cache(draws:Draw[],poolSize:number,budget:number,sourceSha256?:string):Promise<WorkerResult>{
 const sorted=[...draws].sort((a,b)=>a.drawId-b.drawId);
 const latest=sorted.at(-1);
 if(!latest)return Promise.reject(new Error("No hay sorteos para calcular V5."));
 const saved=readCache();
 if(sourceSha256&&saved&&saved.schemaVersion===2&&saved.poolSize===poolSize&&saved.budget===budget&&
  saved.latestDrawId===latest.drawId&&saved.datasetCount===sorted.length&&saved.sourceSha256===sourceSha256){
  return Promise.resolve({report:reportFromCache(saved),cache:saved,cacheStatus:"loaded"});
 }
 const key=[sourceSha256??"unverified",latest.drawId,sorted.length,poolSize,budget].join(":");
 if(activeJob?.key===key)return activeJob.promise;
 const promise=new Promise<WorkerResult>((resolve,reject)=>{
  const worker=new Worker(new URL("./HybridV5.worker.ts",import.meta.url),{type:"module"});
  worker.onmessage=(event:MessageEvent<{type:string;report?:Report;cache?:Cache;cacheStatus?:WorkerResult["cacheStatus"];message?:string}>)=>{
   worker.terminate();
   if(event.data.type!=="success"||!event.data.report||!event.data.cache){
    reject(new Error(event.data.message??"No se pudo actualizar la ventana V5"));return;
   }
   try{window.localStorage.setItem(CACHE_KEY,JSON.stringify(event.data.cache));}catch{/* El resultado sigue disponible aunque el navegador no permita persistirlo. */}
   resolve({report:event.data.report,cache:event.data.cache,cacheStatus:event.data.cacheStatus??"loaded"});
  };
  worker.onerror=()=>{
   worker.terminate();
   reject(new Error("Falló el proceso V5 en segundo plano."));
  };
  worker.postMessage({draws:sorted,poolSize,budget,cache:saved,sourceSha256});
 });
 activeJob={key,promise};
 promise.then(()=>{if(activeJob?.promise===promise)activeJob=null;},()=>{if(activeJob?.promise===promise)activeJob=null;});
 return promise;
}
export function HybridV5CacheUpdater({draws,poolSize=3,budget=5,enabled=false,snapshotSha256}:{draws:Draw[];poolSize?:number;budget?:number;enabled?:boolean;snapshotSha256?:string}){
 useEffect(()=>{
  if(!enabled||!draws.length)return;
  // Nunca inicializar los 1,040 rankings históricos durante el arranque de la app.
  // En segundo plano solo se actualiza una ventana que ya fue creada desde V5.
  const existing=readCache();
  if(!existing||existing.schemaVersion!==2)return;
  void ensureV5Cache(draws,poolSize,budget,snapshotSha256).catch(()=>{});
 },[draws,poolSize,budget,enabled,snapshotSha256]);
 return null;
}
export default function HybridV5Panel({draws,poolSize=3,budget=5,onClose,snapshotSha256}:{draws:Draw[];poolSize?:number;budget?:number;onClose:()=>void;snapshotSha256?:string}){
 const [report,setReport]=useState<Report|null>(null);
 const [error,setError]=useState("");
 const [loading,setLoading]=useState(true);
 const [cacheStatus,setCacheStatus]=useState("");
 useEffect(()=>{
  let active=true;
  setLoading(true);setError("");setReport(null);setCacheStatus("");
  // No ejecutar el bootstrap histórico masivo al abrir el modal: evita que
  // una primera inicialización agote la memoria del navegador.
  const existing=readCache();
  if(!existing||existing.schemaVersion!==2){
   setError("La ventana V5 todavía no está inicializada en este navegador. Se ha detenido el cálculo histórico automático para proteger la aplicación. La interfaz permanece disponible; primero debe generarse y guardarse la ventana base.");
   setLoading(false);
   return()=>{active=false;};
  }
  ensureV5Cache(draws,poolSize,budget,snapshotSha256).then(result=>{
   if(!active)return;
   setReport(result.report);
   setCacheStatus(CACHE_STATUS[result.cacheStatus]??"Ventana V5 lista");
   setLoading(false);
  }).catch(reason=>{
   if(!active)return;
   setError(reason instanceof Error?reason.message:"No se pudo actualizar la ventana V5");
   setLoading(false);
  });
  return()=>{active=false;};
 },[draws,poolSize,budget,snapshotSha256]);
 return <div className="fixed inset-0 z-[250] flex items-center justify-center bg-[#030712]/95 p-2 md:p-5"><div className="flex max-h-[96vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-cyan-800/60 bg-slate-950 shadow-2xl">
  <header className="flex shrink-0 items-center justify-between border-b border-slate-800 p-3"><div><div className="text-[10px] font-black uppercase tracking-[.2em] text-cyan-300">TRIS · algoritmo V5</div><h2 className="text-xl font-black text-white">Algoritmo V5 · ranking por posición</h2><p className="text-[10px] text-slate-400">Ventana persistente R1–R5 · {budget} candidatos · historial acotado</p></div><button onClick={onClose} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200">Cerrar ×</button></header>
  {loading?<div className="m-4 flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-cyan-900/40 bg-cyan-950/10 p-6 text-center"><div className="h-8 w-8 animate-spin rounded-full border-2 border-cyan-300/20 border-t-cyan-300"/><div className="text-sm font-bold text-cyan-100">Cargando ventana V5</div><p className="max-w-lg text-[10px] text-slate-400">La ventana se actualiza al verificarse un nuevo sorteo. Si no hay novedades, se reutilizan los datos guardados.</p></div>:error?<div className="m-4 rounded-xl border border-rose-800/50 p-4 text-sm text-rose-200">{error}</div>:!report?<div className="m-4 rounded-xl border border-amber-800/50 p-4 text-sm text-amber-200">No hay una ventana V5 disponible.</div>:<div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 md:p-4">
   <div className="flex flex-wrap justify-between gap-2 text-[10px] text-slate-400"><span>Último concurso #{report.latest.drawId} · {report.latest.digits.join("")} · siguiente #{report.nextDraw}</span><span>Ventana evaluada #{report.firstDraw}–#{report.lastDraw} · {report.evaluated} sorteos</span></div>
   <div className="rounded-lg border border-emerald-900/50 bg-emerald-950/10 px-3 py-2 text-[10px] text-emerald-200">{cacheStatus}. Se conserva una ventana móvil de 1,000 rankings base y 30 resultados V5; los datos antiguos se sustituyen, no se acumulan.</div>
   <section className="rounded-xl border border-cyan-800/50 bg-cyan-950/10 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold text-cyan-200">Próximo sorteo · ranking V5</h3><p className="text-[10px] text-slate-400">Ranking caracterizado de forma independiente para cada posición R1–R5.</p></div><span className="rounded-full border border-amber-700/60 px-2 py-1 text-[9px] font-bold text-amber-200">Experimental</span></div><div className="mt-3 grid gap-2 sm:grid-cols-5">{POSITIONS.map(p=><article key={p} className="rounded-lg border border-slate-800 bg-slate-950 p-2"><b className="text-xs text-white">R{p+1}</b><div className="mt-2 flex flex-wrap gap-1">{report.forecast[p].map((d,i)=><span key={i} className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-cyan-500/40 bg-cyan-500/10 font-mono text-sm font-bold text-cyan-100">{d}</span>)}</div><div className="mt-2 text-[9px] text-slate-500">Ventana {(report.config?.[p]??V5_CONFIG[p]).window} · α {(report.config?.[p]??V5_CONFIG[p]).priorStrength}</div></article>)}</div></section>
   <section className="overflow-hidden rounded-xl border border-slate-800"><div className="border-b border-slate-800 p-3"><h3 className="text-sm font-bold text-slate-200">Detalle cronológico · últimos 30 sorteos · V5</h3><p className="text-[10px] text-slate-500">Sorteos más recientes primero. Verde indica que el dígito real quedó dentro del Top 5 de esa posición.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[900px] text-[10px]"><thead className="sticky top-0 bg-slate-900 text-slate-400"><tr><th className="p-2 text-left">Concurso</th><th className="p-2">Resultado</th>{POSITIONS.map(p=><th key={p} className="p-2">R{p+1} · Top 5</th>)}<th className="p-2">Hits</th></tr></thead><tbody>{[...report.correctedRecent].reverse().map(row=><tr key={row.drawId} className="border-t border-slate-800/80"><td className="p-2 font-mono text-slate-300">#{row.drawId}</td><td className="p-2 text-center font-mono font-bold text-white">{row.result}</td>{row.candidates.map((pool,p)=><td key={p} className="p-2 text-center"><div className="font-mono text-slate-300">{pool.map((d,i)=><span key={i} className={d===row.actual[p]?"rounded bg-emerald-900/60 px-0.5 font-black text-emerald-200":""}>{d}{i<pool.length-1?" · ":""}</span>)}</div><div className={pool.includes(row.actual[p])?"mt-1 text-emerald-300":"mt-1 text-slate-600"}>Real: {row.actual[p]} · {pool.includes(row.actual[p])?"INCLUIDO":"FUERA"}</div></td>)}<td className="p-2 text-center font-bold text-cyan-200">{row.hits}/5</td></tr>)}</tbody></table></div></section>
   <section className="rounded-xl border border-amber-900/50 bg-amber-950/10 p-3"><h3 className="text-xs font-bold text-amber-200">Trazabilidad de la ventana V5</h3><ul className="mt-2 list-disc space-y-1 pl-4 text-[10px] text-slate-400"><li>La ventana de calibración conserva los últimos 1,000 rankings base; los resultados mostrados conservan únicamente los últimos 30 sorteos.</li><li>La calibración se mantiene fija durante bloques de 40 sorteos y se renueva al completar cada bloque, usando exclusivamente sorteos anteriores.</li><li>Los parámetros por posición permanecen congelados: R1 100/20, R2 100/50, R3 300/50, R4 1000/20 y R5 100/5.</li><li>La caché se guarda localmente en una sola entrada y se sobrescribe en cada actualización; no crece con el paso de los sorteos.</li></ul></section>
  </div>}
 </div></div>;
}