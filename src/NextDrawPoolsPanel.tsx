import React,{useMemo,useState} from "react";
import {buildPool,digitStats,type Digit,type PoolMethod} from "./research-core";

type PoolDraw={drawId:number;date?:string;digits:number[]};
type MethodKey=PoolMethod|"balanced-80-20"|"balanced-70-30";
const METHODS:{id:MethodKey;name:string;detail:string}[]=[
{id:"frequency",name:"Frecuencia histórica",detail:"Ranking por conteo de todo el histórico previo"},
{id:"long-absence",name:"Ausencia larga",detail:"Prioriza dígitos con más concursos sin aparecer"},
{id:"short-absence",name:"Ausencia corta",detail:"Prioriza dígitos vistos más recientemente"},
{id:"balanced",name:"Balanceado base",detail:"Frecuencia reciente + ausencia normalizada"},
{id:"recent-frequency",name:"Frecuencia reciente",detail:"Conteo dentro de la ventana seleccionada"},
{id:"balanced-80-20",name:"Balanceado 80/20",detail:"80% frecuencia reciente · 20% ausencia"},
{id:"balanced-70-30",name:"Balanceado 70/30",detail:"70% frecuencia reciente · 30% ausencia"}];
function weightedBalanced(history:number[],size:number,windowSize:number,frequencyWeight:number):number[]{
 const recent=history.slice(-windowSize),stats=digitStats(recent as Digit[]),denom=Math.max(1,recent.length);
 return Array.from({length:10},(_,digit)=>digit).sort((a,b)=>{
  const score=(digit:number)=>frequencyWeight*stats[digit].rate+(1-frequencyWeight)*stats[digit].currentAbsence/denom;
  return score(b)-score(a)||a-b;
 }).slice(0,size);
}
export default function NextDrawPoolsPanel({draws,sourceVerified,snapshotSha256}:{draws:PoolDraw[];sourceVerified:boolean;snapshotSha256?:string}){
 const [poolSize,setPoolSize]=useState(3),[windowSize,setWindowSize]=useState(150);
 const sorted=useMemo(()=>[...draws].sort((a,b)=>a.drawId-b.drawId),[draws]),latest=sorted.at(-1);
 const methods=useMemo(()=>METHODS.map(method=>{
  const pools=Array.from({length:5},(_,position)=>{
   const history=sorted.map(draw=>draw.digits[position]);
   if(method.id==="balanced-80-20")return weightedBalanced(history,poolSize,windowSize,.8);
   if(method.id==="balanced-70-30")return weightedBalanced(history,poolSize,windowSize,.7);
   return buildPool(history as Digit[],method.id as PoolMethod,poolSize,windowSize);
  });
  // Pick reproducible: primer dígito del ranking de cada posición para este método.
  const pick=pools.map(pool=>pool[0]).join("");
  return {...method,pools,pick};
 }),[sorted,poolSize,windowSize]);
 return <section className="space-y-4 rounded-2xl border border-cyan-800/50 bg-slate-900/50 p-4 md:p-5">
  <header className="flex flex-wrap items-start justify-between gap-3"><div><div className="text-[10px] font-black uppercase tracking-[.2em] text-cyan-300">Dashboard principal · módulo 01</div><h2 className="mt-1 text-2xl font-bold text-white">Próximo sorteo</h2><p className="mt-1 text-sm text-slate-400">Pools de dígitos por posición para los siete métodos de investigación</p></div>
   <div className="rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-right"><div className="text-[10px] uppercase tracking-wider text-slate-500">Concurso objetivo</div><div className="text-xl font-black text-cyan-200">{latest?"#"+(latest.drawId+1):"—"}</div><div className="text-[10px] text-slate-500">Corte histórico {latest?"#"+latest.drawId:"no disponible"}</div></div>
  </header>
  <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
   <label className="text-xs text-slate-300">Dígitos por posición <select value={poolSize} onChange={e=>setPoolSize(Number(e.target.value))} className="ml-2 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5">{Array.from({length:9},(_,i)=>i+2).map(n=><option key={n} value={n}>{n}</option>)}</select></label>
   <label className="text-xs text-slate-300">Ventana de frecuencia/ausencia <select value={windowSize} onChange={e=>setWindowSize(Number(e.target.value))} className="ml-2 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5">{[50,100,150,200,500].map(n=><option key={n} value={n}>{n} sorteos</option>)}</select></label>
   <div className={sourceVerified?"ml-auto text-[10px] text-emerald-300":"ml-auto text-[10px] text-amber-300"}>{sourceVerified?"Fuente canónica verificada":"Fuente no verificada · pools provisionales"}</div>
  </div>
  <section className="rounded-xl border border-cyan-700/40 bg-cyan-950/20 p-3 md:p-4">
   <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold text-white">Picks por método · sorteo #{latest?latest.drawId+1:"—"}</h3><p className="mt-1 text-[11px] text-slate-400">Cada pick toma el dígito #1 de cada posición en el ranking del método. Los pools completos aparecen debajo.</p></div><span className="rounded-full border border-cyan-700/50 px-2 py-1 text-[10px] text-cyan-200">5 posiciones · 7 métodos</span></div>
   <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{methods.map((method,index)=><article key={method.id+"-pick"} className="rounded-lg border border-slate-700/80 bg-slate-950/80 p-3">
    <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-400">Método {index+1}</div><div className="mt-1 text-xs font-semibold text-slate-200">{method.name}</div>
    <div className="mt-2 flex items-center justify-between gap-1">{method.pick.split("").map((digit,position)=><span key={position} className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/10 font-mono text-xl font-black text-cyan-100">{digit}</span>)}</div>
    <div className="mt-2 text-[10px] text-slate-500">R1 · R2 · R3 · R4 · R5</div>
   </article>)}</div>
  </section>
  <div className="grid gap-3 xl:grid-cols-2">{methods.map((method,index)=><article key={method.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 md:p-4">
   <div className="flex flex-wrap items-start justify-between gap-2"><div><div className="text-[10px] font-bold uppercase tracking-wider text-cyan-400">Método {index+1}</div><h3 className="mt-1 font-bold text-slate-100">{method.name}</h3><p className="mt-1 text-[11px] text-slate-500">{method.detail}</p></div><span className="rounded-full border border-slate-700 px-2 py-1 text-[10px] text-slate-400">{poolSize} dígitos × 5 posiciones</span></div>
   <div className="mt-3 grid grid-cols-5 gap-1.5">{method.pools.map((pool,position)=><div key={position} className="min-w-0 rounded-lg border border-slate-800 bg-slate-900/80 p-2"><div className="mb-2 text-center text-[10px] font-bold text-cyan-300">R{position+1}</div><div className="flex flex-wrap justify-center gap-1">{pool.map(digit=><span key={digit} className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-cyan-500/30 bg-cyan-500/10 font-mono text-xs font-bold text-cyan-100">{digit}</span>)}</div></div>)}</div>
  </article>)}</div>
  <footer className="space-y-1 border-t border-slate-800 pt-3 text-[10px] text-slate-500"><p>Los métodos originales conservan sus reglas actuales. Las variantes 80/20 y 70/30 combinan la tasa de frecuencia en la ventana con la ausencia actual normalizada por el tamaño de esa ventana.</p><p>{sorted.length} sorteos disponibles · {latest?.date??"Fecha no informada"} · {snapshotSha256?"SHA-256 "+snapshotSha256.slice(0,16):"Huella no disponible"}</p><p>Los pools son filtros descriptivos de dígitos, no probabilidades ni garantía de acierto. El próximo concurso usa exclusivamente el histórico anterior al corte mostrado.</p></footer>
 </section>;
}
