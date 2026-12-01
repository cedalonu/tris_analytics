import React from "react";

const rows=[
 {name:"V3 · Consenso + Equilibrio",hits:131,rate:52.4,delta:0,ci:"Referencia"},
 {name:"M1 + M2 · ventana 100",hits:142,rate:56.8,delta:4.4,ci:"−4.0 a +12.8 pp",p:"0.351"},
 {name:"M3 · ventana 200",hits:140,rate:56.0,delta:3.6,ci:"−5.2 a +12.4 pp",p:"0.474"}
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
  <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3 text-[11px] leading-relaxed text-slate-300"><b className="text-white">Lectura:</b> M1+M2/100 obtiene el mayor resultado puntual (+4.40 pp), pero su comparación pareada registra 63 victorias, 52 derrotas y 135 empates; p=0.351 e IC 95% [−4.0, +12.8] pp. M3/200: p=0.474 e IC 95% [−5.2, +12.4] pp. Los intervalos incluyen cero.</div>
  <p className="text-[10px] leading-relaxed text-slate-500">Estos 250 objetivos corresponden a la ablación inicial exploratoria. La promoción se decide con el protocolo anidado posterior: discovery 60%, validation 20% y holdout final 20%, todos cronológicos y disjuntos. Evaluación retrospectiva cronológica, no prospectiva real. No se requiere esperar sorteos futuros. V3 permanece como referencia; M1+M2/100 y M3/200 permanecen experimentales. CP@5 no es probabilidad calibrada ni garantía de acierto.</p>
  <div className="border-t border-slate-800 pt-4 space-y-3">
   <div className="flex flex-wrap items-start justify-between gap-2"><div><div className="text-[10px] font-black uppercase tracking-[.2em] text-cyan-300">Validación anidada · 25,990 concursos</div><h4 className="mt-1 text-base font-bold text-white">Discovery → validation → holdout</h4><p className="mt-1 text-xs text-slate-400">Concursos 11033–37022 · cortes cronológicos disjuntos · 75 configuraciones exploradas.</p></div><span className="rounded-full border border-amber-700/50 bg-amber-950/30 px-3 py-1 text-[10px] font-semibold text-amber-200">V3 se mantiene principal</span></div>
   <div className="grid gap-2 sm:grid-cols-3">
    <div className="rounded-xl border border-slate-800 p-3"><div className="text-[10px] text-slate-500">Discovery · 15,444</div><div className="mt-1 text-xl font-bold text-white">51.07%</div><div className="text-[10px] text-slate-500">mejor: M1+M3 · ventana 500</div></div>
    <div className="rounded-xl border border-slate-800 p-3"><div className="text-[10px] text-slate-500">Validation · 5,198</div><div className="mt-1 text-xl font-bold text-white">51.15%</div><div className="text-[10px] text-slate-500">M0+M1+M3 · ventana 50</div></div>
    <div className="rounded-xl border border-slate-800 p-3"><div className="text-[10px] text-slate-500">Holdout · 5,198</div><div className="mt-1 text-xl font-bold text-white">50.73%</div><div className="text-[10px] text-slate-500">selección congelada antes del holdout</div></div>
   </div>
   <div className="overflow-x-auto rounded-xl border border-slate-800"><table className="w-full min-w-[560px] text-left text-xs"><thead className="bg-slate-900 text-slate-400"><tr><th className="p-3">Holdout · configuración</th><th className="p-3 text-right">CP@5</th><th className="p-3 text-right">Aciertos</th><th className="p-3">Δ vs V3</th></tr></thead><tbody>
    <tr className="border-t border-slate-800"><td className="p-3 font-semibold text-slate-200">V3 · Consenso + Equilibrio</td><td className="p-3 text-right font-mono">50.54%</td><td className="p-3 text-right font-mono">2,627/5,198</td><td className="p-3">Referencia</td></tr>
    <tr className="border-t border-slate-800"><td className="p-3 font-semibold text-slate-200">M0+M1+M3 · ventana 50</td><td className="p-3 text-right font-mono text-cyan-200">50.73%</td><td className="p-3 text-right font-mono">2,637/5,198</td><td className="p-3">+0.19 pp</td></tr>
   </tbody></table></div>
   <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3 text-[11px] leading-relaxed text-slate-300"><b className="text-white">Comparación pareada:</b> 1,313 victorias / 1,303 derrotas / 2,582 empates; McNemar p=0.8603; IC bootstrap pareado 95% [−1.85, +2.12] pp. La diferencia no es significativa, no alcanza el umbral de +2 pp y el intervalo incluye cero. La candidata queda experimental; no sustituye V3.</div>
   <p className="text-[10px] leading-relaxed text-slate-500">Discovery: 60% (sólo exploración); validation: 20% (selección de M0+M1+M3-w50); holdout: 20% (evaluado una sola vez, sin reajuste). Hash SHA-256 del CSV: 88303a95444eb09a2082335d41a5e5f51190f3150f41f53803eb7b4fadcc9ceb. CP@5 es una métrica histórica de cobertura, no una probabilidad calibrada ni una garantía.</p>
  </div>
 </section>;
}