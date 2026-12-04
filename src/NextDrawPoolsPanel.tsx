import React,{useMemo,useState} from "react";
import HybridV5Panel from "./HybridV5Panel";

type PoolDraw={drawId:number;date?:string;digits:number[]};

class V5ErrorBoundary extends React.Component<{onClose:()=>void;children:React.ReactNode},{hasError:boolean;message:string;stack:string}>{
 constructor(props:{onClose:()=>void;children:React.ReactNode}){super(props);this.state={hasError:false,message:"",stack:""};}
 static getDerivedStateFromError(error:Error){return {hasError:true,message:error?.message||String(error),stack:""};}
 componentDidCatch(error:Error,info:React.ErrorInfo){console.error("[TRIS V5 render error]",error,info.componentStack);this.setState({stack:info.componentStack||"Component stack no disponible"});}
 render(){
  if(this.state.hasError)return <div className="fixed inset-0 z-[260] flex items-center justify-center bg-slate-950 p-4"><div className="w-full max-w-lg rounded-xl border border-rose-800/60 bg-slate-900 p-5"><h2 className="text-base font-bold text-rose-200">V5 se detuvo de forma segura</h2><p className="mt-2 text-sm text-slate-300">Error detectado al mostrar V5:</p><pre className="mt-2 max-h-24 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-3 text-xs text-rose-200">{this.state.message}</pre><p className="mt-3 text-xs font-semibold text-slate-300">Componente que falla:</p><pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-3 text-[10px] text-amber-200">{this.state.stack||"Obteniendo traza del componente…"}</pre><p className="mt-2 text-xs text-slate-400">El resto del dashboard permanece protegido. No se reconstruyó el histórico.</p><button onClick={this.props.onClose} className="mt-4 rounded-lg border border-slate-600 px-4 py-2 text-sm text-white">Cerrar V5</button></div></div>;
  return this.props.children;
 }
}

export default function NextDrawPoolsPanel({draws,sourceVerified,snapshotSha256}:{draws:PoolDraw[];sourceVerified:boolean;snapshotSha256?:string}){
 const [showV5,setShowV5]=useState(false);
 const sorted=useMemo(()=>[...draws].sort((a,b)=>a.drawId-b.drawId),[draws]);
 const latest=sorted.at(-1);
 return <>
  <section className="flex h-full min-h-0 flex-col gap-3 overflow-hidden rounded-2xl border border-cyan-800/50 bg-slate-900/50 p-3 md:p-4">
  <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-800 pb-3">
   <div className="min-w-0">
    <div className="text-[9px] font-black uppercase tracking-[.2em] text-cyan-300">TRIS · herramientas especializadas</div>
    <h2 className="text-lg font-black leading-tight text-white">Centro de análisis y estrategias</h2>
    <p className="text-[10px] text-slate-500">Sorteo de referencia #{ latest?.drawId??"—" } · { sorted.length.toLocaleString("es-MX") } sorteos históricos</p>
   </div>
  </header>
  <div className="grid shrink-0 grid-cols-1">
   <button onClick={()=>setShowV5(true)} className="rounded-xl border border-cyan-700/70 bg-cyan-950/30 p-4 text-left text-xs font-bold text-cyan-100 transition hover:bg-cyan-950/50">
    <span className="block text-sm">Algoritmo V5 ↗</span>
    <span className="mt-1 block text-[10px] font-normal text-slate-400">Ranking histórico independiente por posición · ventana persistente.</span>
   </button>
  </div>
  <footer className="mt-auto flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2 text-[9px] text-slate-500">
   <span className={sourceVerified?"text-emerald-300":"text-amber-300"}>{sourceVerified?"Fuente canónica verificada":"Fuente no verificada · salida provisional"}</span>
   <span>SHA-256 {snapshotSha256?snapshotSha256.slice(0,16):"no disponible"}</span>
   <span>Algoritmo V5 · acceso único</span>
  </footer>
 </section>
  {showV5&&<V5ErrorBoundary onClose={()=>setShowV5(false)}><HybridV5Panel draws={sorted} poolSize={3} budget={5} snapshotSha256={snapshotSha256} onClose={()=>setShowV5(false)}/></V5ErrorBoundary>}
 </>;
}
