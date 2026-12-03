import React,{useMemo} from "react";
import {buildV4Report} from "./HybridV4Panel";

type Draw={drawId:number;date?:string;digits:number[]};
type CorrectionConfig={window:number;priorStrength:number};
type Row={drawId:number;result:string;actual:number[];rankings:number[][];candidates:number[][];hits:number};
const POSITIONS=[0,1,2,3,4];
const CONFIG:CorrectionConfig[]=[
 {window:100,priorStrength:20},
 {window:100,priorStrength:50},
 {window:300,priorStrength:50},
 {window:1000,priorStrength:20},
 {window:100,priorStrength:5}
];
const BLOCK_SIZE=40;
function calibrate(rows:Row[],position:number,config:CorrectionConfig){
 const train=rows.slice(-config.window);
 if(train.length!==config.window)throw new Error("Historial insuficiente para calibrar R"+(position+1));
 const opportunities=Array.from({length:10},()=>Array(10).fill(0));
 const hits=Array.from({length:10},()=>Array(10).fill(0));
 const base=Array(10).fill(0);
 for(const row of train){
  const actual=row.actual[position];base[actual]++;
  for(let digit=0;digit<10;digit++){
   const rank=row.rankings[position].indexOf(digit);
   if(rank>=0){opportunities[digit][rank]++;if(actual===digit)hits[digit][rank]++;}
  }
 }
 return (ranking:number[])=>ranking.map((digit,index)=>({
  digit,index,
  score:(hits[digit][index]+config.priorStrength*(base[digit]/config.window))/(opportunities[digit][index]+config.priorStrength)
 })).sort((a,b)=>b.score-a.score||a.index-b.index||a.digit-b.digit).map(x=>x.digit);
}
function applyBlockCorrection(rows:Row[],start:number):number[][][]{
 const block=rows.slice(start,start+BLOCK_SIZE);
 return block.map(row=>POSITIONS.map(position=>calibrate(rows.slice(start-CONFIG[position].window,start),position,CONFIG[position])(row.rankings[position])));
}
function buildV5Report(draws:Draw[],poolSize:number,budget:number){
 const base=buildV4Report(draws,poolSize,budget,1040) as any;
 if(!base||!base.forecastRankings||base.backtest.length<1040)return null;
 const rows=base.backtest as Row[];
 const corrected:Row[]=[];
 for(let start=1000;start+BLOCK_SIZE<=rows.length;start+=BLOCK_SIZE){
  const ranked=applyBlockCorrection(rows,start);
  for(let offset=0;offset<ranked.length;offset++){
   const source=rows[start+offset],rankings=ranked[offset],candidates=rankings.map(x=>x.slice(0,5));
   corrected.push({...source,rankings,candidates,hits:candidates.filter((pool,p)=>pool.includes(source.actual[p])).length});
  }
 }
 const latestTrain=rows.slice(-1000);
 const forecastRankings=POSITIONS.map(position=>calibrate(latestTrain,position,CONFIG[position])(base.forecastRankings[position]));
 const forecast=forecastRankings.map(r=>r.slice(0,5));
 const baselineRecent=rows.slice(-20),correctedRecent=corrected.slice(-20);
 const countIntegral=(items:Row[])=>items.filter(row=>row.rankings.every((ranking,p)=>ranking.slice(0,5).includes(row.actual[p]))).length;
 const baselineByPosition=POSITIONS.map(p=>baselineRecent.filter(r=>r.candidates[p].includes(r.actual[p])).length);
 const correctedByPosition=POSITIONS.map(p=>correctedRecent.filter(r=>r.candidates[p].includes(r.actual[p])).length);
 return {latest:base.latest,nextDraw:base.nextDraw,forecast,forecastRankings,baselineRecent,correctedRecent,baselineByPosition,correctedByPosition,baselineHits:baselineByPosition.reduce((a,b)=>a+b,0),correctedHits:correctedByPosition.reduce((a,b)=>a+b,0),baselineIntegral:countIntegral(baselineRecent),correctedIntegral:countIntegral(correctedRecent),evaluated:corrected.length,firstDraw:corrected[0]?.drawId,lastDraw:corrected.at(-1)?.drawId,config:CONFIG};
}
const pct=(n:number,d:number)=>d?(n/d*100).toFixed(1)+"%":"—";
export default function HybridV5Panel({draws,poolSize=3,budget=5,onClose}:{draws:Draw[];poolSize?:number;budget?:number;onClose:()=>void}){
 const report=useMemo(()=>buildV5Report(draws,poolSize,budget),[draws,poolSize,budget]);
 return <div className="fixed inset-0 z-[250] flex items-center justify-center bg-[#030712]/95 p-2 md:p-5"><div className="flex max-h-[96vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-cyan-800/60 bg-slate-950 shadow-2xl">
  <header className="flex shrink-0 items-center justify-between border-b border-slate-800 p-3"><div><div className="text-[10px] font-black uppercase tracking-[.2em] text-cyan-300">TRIS · algoritmo V5</div><h2 className="text-xl font-black text-white">Algoritmo V5 · corrector de ranking por posición</h2><p className="text-[10px] text-slate-400">V4 intacta + segundo ordenamiento histórico independiente R1–R5 · {budget} candidatos</p></div><button onClick={onClose} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200">Cerrar ×</button></header>
  {!report?<div className="m-4 rounded-xl border border-amber-800/50 p-4 text-sm text-amber-200">Se requieren al menos 1,040 sorteos evaluables y rankings V4 completos para ejecutar el corrector sin reducir su ventana de entrenamiento.</div>:<div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 md:p-4">
   <div className="flex flex-wrap justify-between gap-2 text-[10px] text-slate-400"><span>Último concurso #{report.latest.drawId} · {report.latest.digits.join("")} · siguiente #{report.nextDraw}</span><span>Walk-forward corregido #{report.firstDraw}–#{report.lastDraw} · {report.evaluated} sorteos</span></div>
   <section className="rounded-xl border border-cyan-800/50 bg-cyan-950/10 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold text-cyan-200">Próximo sorteo · ranking corregido V5</h3><p className="text-[10px] text-slate-400">Cada posición conserva su motor V4 y aplica su corrector específico.</p></div><span className="rounded-full border border-amber-700/60 px-2 py-1 text-[9px] font-bold text-amber-200">Experimental · no validado como mejora</span></div><div className="mt-3 grid gap-2 sm:grid-cols-5">{POSITIONS.map(p=><article key={p} className="rounded-lg border border-slate-800 bg-slate-950 p-2"><b className="text-xs text-white">R{p+1}</b><div className="mt-2 flex flex-wrap gap-1">{report.forecast[p].map((d,i)=><span key={i} className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-cyan-500/40 bg-cyan-500/10 font-mono text-sm font-bold text-cyan-100">{d}</span>)}</div><div className="mt-2 text-[9px] text-slate-500">Ventana {report.config[p].window} · α {report.config[p].priorStrength}</div></article>)}</div></section>
   <section className="rounded-xl border border-slate-800 bg-slate-900/40 p-3"><h3 className="text-sm font-bold text-slate-200">Comparación V4 original vs. V5 corregido · últimos 20 sorteos</h3><p className="mt-1 text-[10px] text-slate-500">Mismos concursos, mismo motor base. V5 solo cambia el orden del ranking.</p><div className="mt-3 grid gap-2 sm:grid-cols-4"><div className="rounded-lg border border-slate-800 bg-slate-950 p-3"><div className="text-[10px] text-slate-400">Aciertos posicionales V4</div><div className="text-2xl font-black text-slate-100">{report.baselineHits}/100</div></div><div className="rounded-lg border border-cyan-900/60 bg-slate-950 p-3"><div className="text-[10px] text-cyan-300">Aciertos posicionales V5</div><div className="text-2xl font-black text-cyan-100">{report.correctedHits}/100</div><div className="text-[10px] text-slate-500">Δ {report.correctedHits-report.baselineHits>0?"+":""}{report.correctedHits-report.baselineHits}</div></div><div className="rounded-lg border border-slate-800 bg-slate-950 p-3"><div className="text-[10px] text-slate-400">Integrales V4</div><div className="text-2xl font-black text-slate-100">{report.baselineIntegral}/20</div></div><div className="rounded-lg border border-cyan-900/60 bg-slate-950 p-3"><div className="text-[10px] text-cyan-300">Integrales V5</div><div className="text-2xl font-black text-cyan-100">{report.correctedIntegral}/20</div><div className="text-[10px] text-slate-500">Δ {report.correctedIntegral-report.baselineIntegral>0?"+":""}{report.correctedIntegral-report.baselineIntegral}</div></div></div><div className="mt-3 grid grid-cols-5 gap-1.5">{POSITIONS.map(p=><div key={p} className="rounded-lg border border-slate-800 bg-slate-950 p-2 text-center"><div className="text-[10px] text-slate-400">R{p+1}</div><div className="text-sm font-bold text-slate-200">{report.baselineByPosition[p]} → {report.correctedByPosition[p]}</div><div className="text-[9px] text-slate-500">Δ {report.correctedByPosition[p]-report.baselineByPosition[p]}</div></div>)}</div></section>
   <section className="overflow-hidden rounded-xl border border-slate-800"><div className="border-b border-slate-800 p-3"><h3 className="text-sm font-bold text-slate-200">Detalle cronológico · V5</h3><p className="text-[10px] text-slate-500">Sorteos más recientes primero. Verde indica que el dígito real quedó dentro del Top 5 de esa posición.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[900px] text-[10px]"><thead className="sticky top-0 bg-slate-900 text-slate-400"><tr><th className="p-2 text-left">Concurso</th><th className="p-2">Resultado</th>{POSITIONS.map(p=><th key={p} className="p-2">R{p+1} · Top 5</th>)}<th className="p-2">Hits</th></tr></thead><tbody>{[...report.correctedRecent].reverse().map(row=><tr key={row.drawId} className="border-t border-slate-800/80"><td className="p-2 font-mono text-slate-300">#{row.drawId}</td><td className="p-2 text-center font-mono font-bold text-white">{row.result}</td>{row.candidates.map((pool,p)=><td key={p} className="p-2 text-center"><div className="font-mono text-slate-300">{pool.map((d,i)=><span key={i} className={d===row.actual[p]?"rounded bg-emerald-900/60 px-0.5 font-black text-emerald-200":""}>{d}{i<pool.length-1?" · ":""}</span>)}</div><div className={pool.includes(row.actual[p])?"mt-1 text-emerald-300":"mt-1 text-slate-600"}>Real: {row.actual[p]} · {pool.includes(row.actual[p])?"INCLUIDO":"FUERA"}</div></td>)}<td className="p-2 text-center font-bold text-cyan-200">{row.hits}/5</td></tr>)}</tbody></table></div></section>
   <section className="rounded-xl border border-amber-900/50 bg-amber-950/10 p-3"><h3 className="text-xs font-bold text-amber-200">Trazabilidad y criterio de promoción</h3><ul className="mt-2 list-disc space-y-1 pl-4 text-[10px] text-slate-400"><li>Los parámetros por posición se congelaron usando discovery: R1 100/20, R2 100/50, R3 300/50, R4 1000/20 y R5 100/5.</li><li>La corrección usa la tasa histórica del dígito condicionada por el puesto que ocupó en el ranking V4, con suavizado hacia la frecuencia base del dígito.</li><li>Walk-forward por bloques de 40 sorteos; cada bloque se calibra exclusivamente con los sorteos anteriores y con su ventana correspondiente.</li><li>El holdout independiente de 800 sorteos del laboratorio anterior quedó V4 32/800 vs. corregido 29/800 en acierto integral. La integración no convierte esa diferencia en una mejora.</li><li>V4 permanece disponible en el código como baseline y no se alteran sus motores.</li></ul></section>
  </div>}
 </div></div>;
}
