import React from "react";

const rows=[
 {name:"V3 · Consenso + Equilibrio",hits:131,rate:52.4,delta:0,ci:"Referencia"},
 {name:"M1 + M2 · ventana 100",hits:142,rate:56.8,delta:4.4,ci:"−4.0 a +12.8 pp",wins:"63 / 52 / 135",p:"0.351"},
 {name:"M3 · ventana 200",hits:140,rate:56.0,delta:3.6,ci:"−5.2 a +12.4 pp",wins:"—",p:"0.474"}
];
export default function R3WalkForwardPanel(){
 return <section className="rounded-2xl border border-cyan-900/50 bg-slate-950/80 p-4 space-y-4">
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><div className="text-[10px] font-black uppercase tracking-[.2em] text-cyan-300">INA · R3 · evaluación histórica</div><h3 className="mt-1 text-lg font-bold text-white">Ablación inicial · 250 objetivos exploratorios</h3><p className="mt-1 text-xs text-slate-400">Cada propuesta usa exclusivamente el histórico anterior al concurso evaluado.</p></div>
   <span className="rounded-full border border-amber-700/50 bg-amber-950/30 px-3 py-1 text-[10px] font-semibold text-amber-200">Sin superioridad estadística demostrada</span>
  </div>
  <div className="grid gap-2 sm:grid-cols-3">
   <div className="rounded-xl border border-slate-800 p-3"><div className="text-[10px] text-slate-500">Muestra común</div><div className="mt-1 text-2xl font-bold text-white">250</div><div className="text-[10px] text-slate-500">objetivos walk-forward</div></div>
   <div className="rounded-xl border border-slate-800 p-3"><div className="text-[10px] text-slate-500">Candidatos comparados</div><div className="mt-1 text-2xl font-bold text-white">3</div><div className="text-[10px] text-slate-500">mismo presupuesto: 5 dígitos</div></div>
   <div className="rounded-xl border border-slate-800 p-3"><div className="text-[10px] text-slate-500">Ajuste BH · 90 variantes</div><div className="mt-1 text-2xl font-bold text-white">0</div><div className="text-[10px] text-slate-500">configuraciones significativas</div></div>
  </div>
  <div className="overflow-x-auto rounded-xl border border-slate-800"><table className="w-full min-w-[650px] text-left text-xs"><thead className="bg-slate-900 text-slate-400"><tr><th className="p-3">Configuración</th><th className="p-3 text-right">CP@5</th><th className="p-3 text-right">Aciertos</th><th className="p-3">Δ vs V3</th><th className="p-3">IC 95% / p pareado</th></tr></thead><tbody>{rows.map(r=><tr key={r.name} className="border-t border-slate-800"><td className="p-3 font-semibold text-slate-200">{r.name}</td><td className="p-3 text-right font-mono text-cyan-200">{r.rate.toFixed(2)}%</td><td className="p-3 text-right font-mono">{r.hits}/250</td><td className="p-3 font-mono">{r.delta===0?"—":"+"+r.delta.toFixed(2)+" pp"}</td><td className="p-3 text-slate-400">{r.ci}{r.p&&<div className="text-[10px]">p = {r.p}</div>}</td></tr>)}</tbody></table></div>
  <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3 text-[11px] leading-relaxed text-slate-300">
   <b className="text-white">Lectura:</b> M1+M2/100 obtiene el mayor resultado puntual (+4.40 pp), pero su comparación pareada registra 63 victorias, 52 derrotas y 135 empates; p=0.351 e IC 95% [−4.0, +12.8] pp. M3/200: p=0.474 e IC 95% [−5.2, +12.4] pp. Los intervalos incluyen cero.
  </div>
  <p className="text-[10px] leading-relaxed text-slate-500">Estos 250 objetivos corresponden a la ablación inicial exploratoria. La promoción se decide con el protocolo anidado posterior: discovery 60%, validation 20% y holdout final 20%, todos cronológicos y disjuntos. Evaluación retrospectiva cronológica, no prospectiva real. No se requiere esperar sorteos futuros. V3 permanece como referencia; M1+M2/100 y M3/200 permanecen experimentales. CP@5 no es probabilidad calibrada ni garantía de acierto.</p>
 </section>;
}