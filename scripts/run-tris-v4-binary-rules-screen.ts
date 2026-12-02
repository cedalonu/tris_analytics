import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { importTrisCsv } from "../src/research/data-adapter";
import { buildV4Report } from "../src/HybridV4Panel";

const path = process.argv[2] ?? "data/canonical/Tris.csv";
const raw = await readFile(path, "utf8");
const parsed = importTrisCsv(raw);
if (parsed.validation.errors.length) throw new Error(parsed.validation.errors.slice(0, 20).join("\n"));
if (parsed.validation.warnings.some(x => x.startsWith("draw gap "))) throw new Error("CSV has draw gaps; evaluation stopped.");
const draws = parsed.validation.valid;
const report = buildV4Report(draws as any, 3, 5, 300) as any;
if (!report) throw new Error("Unable to rebuild V4.");
const rows = report.backtest as any[];
const indexById = new Map(draws.map((d: any, i: number) => [d.drawId, i]));
const bits = (d: number) => [3, 2, 1, 0].map(k => (d >> k) & 1);
const FEATURE_COUNT = 8;
const PAIRS = [[0,3],[0,4],[1,3],[1,4],[2,3],[2,4],[3,4],[5,7],[6,7],[0,5],[1,6],[2,7]];
type FeatureRow = { f: boolean[]; hit: boolean };
const featuresFor = (history: any[], pos: number, digit: number): boolean[] => {
  const last = history.at(-1), recent3 = history.slice(-3), recent5 = history.slice(-5);
  const neighbors = [pos > 0 ? pos - 1 : -1, pos < 4 ? pos + 1 : -1].filter(x => x >= 0);
  const unique = new Set(last.digits).size;
  return [
    recent3.every(d => d.digits[pos] !== digit),
    recent5.every(d => d.digits[pos] !== digit),
    recent3.some(d => d.digits[pos] === digit),
    last.digits[pos] === digit,
    neighbors.some(p => last.digits[p] === digit),
    unique <= 2,
    unique >= 4,
    unique < 5
  ];
};
// Cache rule-state observations once. Each row's features use only draws before that row.
const featureCache: FeatureRow[][][] = Array.from({length:5},()=>Array.from({length:10},()=>[] as FeatureRow[][]));
for (let i=5;i<draws.length;i++) {
  const history=draws.slice(Math.max(0,i-5),i);
  for(let p=0;p<5;p++) for(let d=0;d<10;d++) {
    featureCache[p][d].push({f:featuresFor(history,p,d),hit:draws[i].digits[p]===d});
  }
}
const binaryScore = (targetIndex:number,pos:number,digit:number):number => {
  const start=Math.max(1,targetIndex-100), targetPrev=bits(draws[targetIndex-1].digits[pos]), candidate=bits(digit);
  let score=0;
  for(let b=0;b<4;b++){
    let n0=0,h0=0,n1=0,h1=0;
    for(let i=start;i<targetIndex;i++){
      const prev=bits(draws[i-1].digits[pos])[b],cur=bits(draws[i].digits[pos])[b];
      if(prev===0){n0++;h0+=cur;}else{n1++;h1+=cur;}
    }
    const ones=targetPrev[b]===0?(h0+1)/(n0+2):(h1+1)/(n1+2);
    const prob=candidate[b]===1?ones:1-ones;
    score+=Math.log(Math.max(1e-9,prob));
  }
  return score;
};
const ruleScore = (targetIndex:number,pos:number,digit:number):number => {
  const cached=featureCache[pos][digit];
  const offset=targetIndex-5, start=Math.max(0,offset-150), current=featuresFor(draws.slice(Math.max(0,targetIndex-5),targetIndex),pos,digit);
  let best=0, supported=false;
  for(const [a,b] of PAIRS){
    if(!current[a]||!current[b]) continue;
    let n=0,h=0;
    for(let j=start;j<offset;j++){
      const row=cached[j];
      if(row.f[a]&&row.f[b]){n++;if(row.hit)h++;}
    }
    if(n>=8){const rate=(h+1)/(n+2);if(!supported||rate>best)best=rate;supported=true;}
  }
  if(supported)return best;
  for(let a=0;a<FEATURE_COUNT;a++){
    if(!current[a])continue;
    let n=0,h=0;
    for(let j=start;j<offset;j++){const row=cached[j];if(row.f[a]){n++;if(row.hit)h++;}}
    if(n>=8){const rate=(h+1)/(n+2);if(!supported||rate>best)best=rate;supported=true;}
  }
  return supported?best:0.1;
};
const evaluate = (mode:"V4"|"BINARIO"|"REGLAS", start:number,end:number) => {
  let integral=0; const posHits=[0,0,0,0,0],dist=Array(6).fill(0);
  for(let i=start;i<end;i++){
    const row=rows[i],idx=indexById.get(row.drawId);
    if(idx===undefined)throw new Error("Missing target draw "+row.drawId);
    const lists:number[][]=[];
    for(let p=0;p<5;p++){
      const base=row.rankings[p] as number[];
      if(mode==="V4"){lists.push(base.slice(0,5));continue;}
      const scored=base.map((digit:number,rank:number)=>({digit,rank,score:mode==="BINARIO"?binaryScore(idx,p,digit):ruleScore(idx,p,digit)}));
      scored.sort((a,b)=>b.score-a.score||a.rank-b.rank);
      lists.push(scored.slice(0,5).map(x=>x.digit));
    }
    let hits=0;
    for(let p=0;p<5;p++)if(lists[p].includes(row.actual[p])){hits++;posHits[p]++;}
    dist[hits]++;if(hits===5)integral++;
  }
  const n=end-start;
  return {n,integralHits:integral,integralPct:100*integral/n,byPosition:posHits.map((hits,p)=>({position:"R"+(p+1),hits,pct:100*hits/n})),distribution:dist};
};
const n=rows.length,s1=Math.floor(n*.5),s2=Math.floor(n*.75);
const segments=[{id:"Discovery",start:0,end:s1},{id:"Validation",start:s1,end:s2},{id:"Holdout",start:s2,end:n}];
const results=segments.map(s=>({segment:s.id,draws:n===0?0:s.end-s.start,firstDraw:rows[s.start]?.drawId,lastDraw:rows[s.end-1]?.drawId,baseline:evaluate("V4",s.start,s.end),binary:evaluate("BINARIO",s.start,s.end),rules:evaluate("REGLAS",s.start,s.end)}));
const result={method:"same frozen V4 ten-digit rankings; compare original top-five against binary-Markov and causal-rule reranking; five prospects per position; integral requires all five positions",source:path,sha256:createHash("sha256").update(raw).digest("hex"),datasetDraws:draws.length,evaluationDraws:n,firstDraw:rows[0]?.drawId,lastDraw:rows.at(-1)?.drawId,candidateCountPerPosition:5,baseRankingLength:10,binary:{encoding:"each digit 0-9 as four bits",model:"per-position first-order bit transition probabilities with Laplace smoothing, estimated from previous 100 transitions; candidate digit log-likelihood"},rules:{features:["digit absent in previous 3","digit absent in previous 5","digit present in previous 3","same position in previous draw","neighbor position in previous draw","previous draw has <=2 unique digits","previous draw has >=4 unique digits","previous draw has duplicates"],model:"predeclared 12 pairwise conditions; rolling 150 prior target draws; Laplace-smoothed hit rates; minimum support 8; fallback to single-feature conditions"},split:segments.map(s=>({id:s.id,n:s.end-s.start,firstDraw:rows[s.start]?.drawId,lastDraw:rows[s.end-1]?.drawId})),results,safeguards:["V4 rankings and all internal motors remain unchanged.","Both experimental methods only reorder the same ten V4-ranked digits; exactly five candidates are retained per position.","Every binary probability and rule rate uses only draws strictly earlier than the target draw.","Chronological 50/25/25 split; no selection based on Validation or Holdout.","Exploratory screen only; no statistical significance or causal claim is made."]};
await mkdir("reports/v4-binary-rules-screen",{recursive:true});
await writeFile("reports/v4-binary-rules-screen/latest.json",JSON.stringify(result,null,2)+"\n");
const lines=["# V4 · comparación rápida: binario vs reglas","","- Histórico válido: "+draws.length,"- Ventana evaluada: "+n+" sorteos (#"+result.firstDraw+"–#"+result.lastDraw+")","- SHA-256: "+result.sha256,"- V4 congelado; ambos métodos reordenan el mismo ranking de diez dígitos y conservan cinco prospectos por posición.","","| Segmento | Método | Integral | R1 | R2 | R3 | R4 | R5 |","|---|---|---:|---:|---:|---:|---:|---:|",...results.flatMap(s=>["V4","BINARIO","REGLAS"].map(k=>{const r=(s as any)[k==="V4"?"baseline":k==="BINARIO"?"binary":"rules"];return "| "+s.segment+" | "+k+" | "+r.integralHits+"/"+r.n+" ("+r.integralPct.toFixed(2)+"%) | "+r.byPosition.map((x:any)=>x.hits+"/"+r.n+" ("+x.pct.toFixed(1)+"%)").join(" | ")+" |";})), "","## Definiciones","","**Binario:** cada dígito se codifica en cuatro bits; se estima la transición de cada bit según el bit correspondiente del sorteo anterior y se ordenan los diez dígitos por verosimilitud conjunta.","","**Reglas:** ocho condiciones observables del historial; se evalúan doce pares predefinidos en una ventana móvil de 150 sorteos anteriores. La tasa condicional suavizada ordena los diez dígitos.","","## Salvaguardas",...result.safeguards.map(x=>"- "+x),"","Esta es una criba rápida, no una conclusión definitiva. Una línea solo merece ampliarse si supera V4 en Validation y Holdout, con mejora integral y sin deteriorar de forma marcada la cobertura posicional."].join("\n");
await writeFile("reports/v4-binary-rules-screen/latest.md",lines+"\n");
console.log(JSON.stringify(result,null,2));

// Dedicated quick-screen workflow trigger.
