import React,{useMemo} from "react";
import {buildR3MotorProposal} from "./research/r3-motor-generator";
import type {Digit} from "./research-core";

type Draw={drawId:number;date?:string;digits:number[]};
type Row={drawId:number;actual:Digit;motor:Digit[];baseline:Digit[];motorHit:boolean;baselineHit:boolean};
function buildReport(draws:Draw[]){
 const sorted=[...draws].filter(d=>Number.isInteger(d.drawId)&&d.digits?.length===5&&d.digits.every(x=>Number.isInteger(x)&&x>=0&&x<=9)).sort((a,b)=>a.drawId-b.drawId);
 if(sorted.length<2)return null;
 const start=Math.max(1,sorted.length-20),rows:Row[]=[];
 for(let index=start;index<sorted.length;index++){
  const target=sorted[index],history=sorted.slice(0,index).map(d=>d.digits[2] as Digit);
  const proposal=buildR3MotorProposal(history,2,3),actual=target.digits[2] as Digit;
  rows.push({drawId:target.drawId,actual,motor:proposal.digits,baseline:proposal.baselineDigits,motorHit:proposal.digits.includes(actual),baselineHit:proposal.baselineDigits.includes(actual)});
 }
 const latest=sorted.at(-1)!;
 const forecast=buildR3MotorProposal(sorted.map(d=>d.digits[2] as Digit),2,3);
 const motorHits=rows.filter(r=>r.motorHit).length,baselineHits=rows.filter(r=>r.baselineHit).length;
 return {latest,rows,forecast,motorHits,baselineHits,drawCount:rows.length};
}
const pct=(hits:number,total:number)=>total?((100*hits/total).toFixed(1)+"%"):"—";
export default function R3MotorExperimentPanel({draws,sourceVerified,snapshotSha256,onClose}:{draws:Draw[];sourceVerified:boolean;snapshotSha256?:string;onClose:()=>void}){
 const report=useMemo(()=>buildReport(draws),[draws]);
 return <div className="fixed inset-0 z-[270] flex items-center justify-center bg-[#030712]/95 p-2 md:p-5">
  <div className="flex max-h-[96vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-cyan-800/60 bg-slate-950 shadow-2xl">
   <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-800 p-3 md:p-4"><div><div className="text-[10px] font-black uppercase tracking-[.2em] text-cyan-300">TRIS · laboratorio posicional</div><h2 className="text-xl font-black text-white">R3 · Selector por motores de incrementos</h2><p className="text-[10px] text-slate-400">V3 Consenso + Equilibrio · selector primario M0–M3 · cinco candidatos</p></div><button onClick={onClose} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200">Cerrar ×</button></header>
   {!report?<div className="m-4 rounded-xl border border-amber-800/50 p-4 text-sm text-amber-200">Se requieren al menos dos sorteos válidos para generar la primera serie de incrementos.</div>:<div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 md:p-4">
    <div className="flex flex-wrap justify-between gap-2 text-[10px] text-slate-400"><span>Último concurso #{report.latest.drawId} · R3={report.latest.digits[2]} · siguiente #{report.latest.drawId+1}</span><span className={sourceVerified?"text-emerald-300":"text-amber-300"}>{sourceVerified?"Fuente verificada":"Fuente sin verificar"} · SHA {snapshotSha256?.slice(0,12)??"no disponible"}</span></div>
    <section className="rounded-xl border border-cyan-800/40 bg-cyan-950/10 p-3">
     <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold text-cyan-200">Propuesta R3 para el siguiente sorteo</h3><p className="text-[10px] text-slate-500">Incrementos pronosticados sobre el último dígito R3, módulo 10.</p></div><span className="rounded-full border border-amber-700/50 px-2 py-1 text-[9px] text-amber-200">Experimental · no sustituye V3</span></div>
     <div className="mt-3 grid gap-2 sm:grid-cols-2">
      <article className="rounded-lg border border-cyan-700/40 bg-slate-950/70 p-3"><div className="text-[10px] uppercase tracking-wider text-cyan-300">Motor generador · propuesta</div><div className="mt-2 flex flex-wrap gap-2">{report.forecast.digits.map(d=><span key={d} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-cyan-400/50 bg-cyan-500/15 font-mono text-lg font-black text-cyan-100">{d}</span>)}</div><div className="mt-2 text-[10px] text-slate-500">Incrementos M0/M1/M2/M3: {Object.entries(report.forecast.motorIncrements).map(([m,d])=>m+"="+d).join(" · ")}</div></article>
      <article className="rounded-lg border border-slate-700 bg-slate-950/70 p-3"><div className="text-[10px] uppercase tracking-wider text-slate-400">Referencia V3 · Consenso + Equilibrio</div><div className="mt-2 flex flex-wrap gap-2">{report.forecast.baselineDigits.map(d=><span key={d} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-500/50 bg-slate-700/30 font-mono text-lg font-black text-slate-200">{d}</span>)}</div><div className="mt-2 text-[10px] text-slate-500">Mezcla fija: 70% orden de motores + 30% consenso/equilibrio como señal de apoyo.</div></article>
     </div>
    </section>
    <section className="rounded-xl border border-emerald-800/40 bg-emerald-950/10 p-3">
     <div className="flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-sm font-bold text-emerald-200">Comparación walk-forward · últimos {report.drawCount} sorteos</h3><p className="text-[10px] text-slate-500">Cada propuesta se reconstruye usando solo concursos anteriores al objetivo.</p></div><div className="flex gap-4 text-right"><div><div className="text-xl font-black text-cyan-200">{report.motorHits}/{report.drawCount}</div><div className="text-[9px] text-slate-500">Motor · {pct(report.motorHits,report.drawCount)}</div></div><div><div className="text-xl font-black text-slate-200">{report.baselineHits}/{report.drawCount}</div><div className="text-[9px] text-slate-500">V3 actual · {pct(report.baselineHits,report.drawCount)}</div></div></div></div>
     <div className="mt-3 overflow-x-auto rounded-lg border border-slate-800"><table className="w-full min-w-[700px] text-[10px]"><thead className="bg-slate-900 text-slate-400"><tr><th className="p-2 text-left">Concurso</th><th className="p-2">R3 real</th><th className="p-2">Motor M0–M3</th><th className="p-2">V3 Consenso+Equilibrio</th></tr></thead><tbody>{report.rows.map(row=><tr key={row.drawId} className="border-t border-slate-800/80"><td className="p-2 font-mono text-slate-300">#{row.drawId}</td><td className="p-2 text-center font-mono font-bold text-white">{row.actual}</td><td className={"p-2 text-center font-mono "+(row.motorHit?"text-emerald-300":"text-rose-300")}>{row.motor.join(" · ")} {row.motorHit?"✓":"×"}</td><td className={"p-2 text-center font-mono "+(row.baselineHit?"text-emerald-300":"text-rose-300")}>{row.baseline.join(" · ")} {row.baselineHit?"✓":"×"}</td></tr>)}</tbody></table></div>
    </section>
    <section className="rounded-xl border border-slate-800 bg-slate-900/30 p-3"><h3 className="text-xs font-bold text-slate-200">Reglas del experimento R3</h3><ul className="mt-2 list-disc space-y-1 pl-4 text-[10px] text-slate-400"><li>M0, M1, M2 y M3 extrapolan la serie de incrementos circulares de R3, con polinomios de grado 0, 1, 2 y 3.</li><li>Cada motor genera un ranking circular de los diez incrementos posibles; los cuatro rankings se agregan sin duplicar dígitos.</li><li>El ranking de motores pesa 70%; el ranking V3 Consenso + Equilibrio pesa 30%. Los empates se resuelven por dígito ascendente.</li><li>El resultado siempre contiene cinco dígitos distintos. El cero se conserva y la conversión es módulo 10.</li><li>Los últimos 20 sorteos son una primera comparación exploratoria, no evidencia suficiente para aprobar una nueva versión.</li></ul></section>
   </div>}
  </div>
 </div>;
}
