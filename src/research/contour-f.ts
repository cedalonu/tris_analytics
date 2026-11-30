import type { Digit } from "../research-core";

const DIGITS: Digit[] = [0,1,2,3,4,5,6,7,8,9];
const mean = (xs:number[]) => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : 0;
const percentile = (xs:number[]) => {
  const sorted=[...xs].sort((a,b)=>a-b);
  return xs.map(x=>sorted.length<2?0.5:sorted.filter(v=>v<x).length/(sorted.length-1));
};
export type FrequencyContourRow = {
  digit: Digit;
  level: number;
  levelMagnitude: number;
  trendMagnitude: number;
  warming: number;
  cooling: number;
  persistence: number;
  scaleAgreement: number;
};
export type FrequencyContourResult = {
  windows:number[];
  rows:FrequencyContourRow[];
  rankings:Record<string,Digit[]>;
  warnings:string[];
};

/**
 * Past-only multiscale frequency contour. Each window compares a trailing
 * block with its immediately preceding block; no future observation is read.
 * Scores are relative ranks, not probabilities or claims of "due" digits.
 */
export function buildFrequencyContour(history:Digit[], requestedWindows=[10,20,50,100]):FrequencyContourResult {
  const windows=[...new Set(requestedWindows.map(w=>Math.max(2,Math.floor(w))))].sort((a,b)=>a-b);
  const ratesByWindow=windows.map(w=>DIGITS.map(d=>history.slice(-w).filter(x=>x===d).length/Math.max(1,Math.min(w,history.length))));
  const priorRatesByWindow=windows.map(w=>DIGITS.map(d=>{
    const block=history.slice(-2*w,-w);
    return block.filter(x=>x===d).length/Math.max(1,block.length);
  }));
  const baselineHistory=history.slice(0,-Math.max(...windows));
  const reference=baselineHistory.length>=10?baselineHistory:history;
  const global=DIGITS.map(d=>reference.length?reference.filter(x=>x===d).length/reference.length:0.1);
  const rows= DIGITS.map((digit,i)=>{
    const levels=windows.map((w,j)=>history.length>=w?ratesByWindow[j][i]-global[i]:0);
    const deltas=windows.map((w,j)=>history.length>=2*w?ratesByWindow[j][i]-priorRatesByWindow[j][i]:0);
    const directions=deltas.filter(x=>Math.abs(x)>1e-12).map(x=>Math.sign(x));
    const persistence=directions.length?Math.abs(directions.reduce((a,b)=>a+b,0))/directions.length:0;
    return {
      digit,
      level:mean(levels),
      levelMagnitude:mean(levels.map(Math.abs)),
      trendMagnitude:mean(deltas.map(Math.abs)),
      warming:mean(deltas),
      cooling:-mean(deltas),
      persistence,
      scaleAgreement:persistence*(directions.length?Math.sign(directions.reduce((a,b)=>a+b,0)):0),
    };
  });
  const rank=(key:keyof Omit<FrequencyContourRow,"digit">, reverse=false)=>{
    const vals=rows.map(r=>r[key]);
    const ranks=percentile(vals);
    return [...rows].map((r,i)=>({digit:r.digit,score:reverse?1-ranks[i]:ranks[i]}))
      .sort((a,b)=>b.score-a.score||a.digit-b.digit).map(x=>x.digit);
  };
  const combine=(parts:number[][],weights:number[])=>{
    const scores=parts.map(p=>{const out=Array(10).fill(0);p.forEach((d,i)=>out[d]=9-i);return out;});
    return DIGITS.map(d=>({digit:d,score:scores.reduce((s,x,j)=>s+x[d]*weights[j],0)}))
      .sort((a,b)=>b.score-a.score||a.digit-b.digit).map(x=>x.digit);
  };
  const rankings={
    "f-level":rank("levelMagnitude"),
    "f-warming":rank("warming"),
    "f-cooling":rank("cooling"),
    "f-persistence":rank("persistence"),
    "f-multiscale":combine([rank("levelMagnitude"),rank("trendMagnitude"),rank("persistence")],[0.4,0.3,0.3]),
  };
  return {windows,rows,rankings,warnings:[
    "Contorno F es descriptivo y relativo; no representa probabilidades calibradas.",
    "Nivel usa la magnitud de la desviación en ambos sentidos; la referencia histórica excluye la ventana más reciente cuando hay suficiente historial.",
    "Tendencia separa magnitud, calentamiento y enfriamiento; la propuesta multiescala no privilegia una sola dirección. Persistencia mide consistencia direccional entre escalas disponibles.",
    "Ventanas sin historia suficiente aportan cero y se mantienen explícitas; requiere mínimo 2×ventana para una comparación temporal.",
    "Solo usa el historial recibido, que debe ser estrictamente anterior al sorteo objetivo."
  ]};
}
