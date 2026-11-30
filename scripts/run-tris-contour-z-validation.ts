#!/usr/bin/env tsx
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { buildResearchPool, type ResearchPoolMethod, type Digit } from "../src/research-core";
import { calculateLegacyPools } from "../src/research/legacy-pool-engine";

type Row = { drawId:number; digits:Digit[] };
const csvPath = resolve(process.argv[2] ?? "data/canonical/Tris.csv");
const outDir = resolve("reports/contour-z-validation");
const raw = (await readFile(csvPath,"utf8")).replace(/^\uFEFF/,"").trim().split(/\r?\n/);
const header = raw.shift()!.split(",").map(x=>x.trim().toUpperCase());
const ix = (name:string) => header.indexOf(name);
if (ix("CONCURSO")<0 || [1,2,3,4,5].some(n=>ix("R"+n)<0)) throw new Error("CSV requiere CONCURSO y R1-R5; ID se ignora.");
const rows:Row[] = raw.map((line,i)=>{
 const c=line.split(",");
 const drawId=Number(c[ix("CONCURSO")]);
 const digits=[1,2,3,4,5].map(n=>Number(c[ix("R"+n)])) as Digit[];
 if(!Number.isInteger(drawId)||digits.some(d=>!Number.isInteger(d)||d<0||d>9)) throw new Error("Fila inválida "+(i+2));
 return {drawId,digits};
}).sort((a,b)=>a.drawId-b.drawId);
for(let i=1;i<rows.length;i++) if(rows[i].drawId===rows[i-1].drawId) throw new Error("CONCURSO duplicado "+rows[i].drawId);

const size=Number(process.env.TRIS_CONTOUR_POOL_SIZE??6);
const minTrain=Math.max(150,Number(process.env.TRIS_CONTOUR_MIN_TRAIN??150));
const sampleLimit=Math.max(30,Number(process.env.TRIS_CONTOUR_SAMPLE_LIMIT??150));
const eligible=Array.from({length:Math.max(0,rows.length-minTrain)},(_,o)=>minTrain+o);
const indices=eligible.length<=sampleLimit?eligible:Array.from({length:sampleLimit},(_,i)=>eligible[Math.floor(i*(eligible.length-1)/(sampleLimit-1))]);
const methods:ResearchPoolMethod[]=["frequency","long-absence","short-absence","balanced","recent-frequency","balanced-80-20","balanced-70-30"];
const legacyKeys=["final","p2","p3","p4","p5","p6","p7"] as const;
const colors=[{name:"red",min:.85},{name:"orange",min:.70},{name:"yellow",min:.50},{name:"green",min:.30},{name:"cyan",min:.15},{name:"blue",min:0}];
type Acc={n:number;hits:number;zSum:number;byZ:Record<string,{n:number;hits:number}>};
const acc=new Map<string,Acc>();
const get=(key:string)=>{let a=acc.get(key);if(!a){a={n:0,hits:0,zSum:0,byZ:{}};acc.set(key,a);}return a;};
let evaluatedDraws=0;
for(const i of indices){
 const prior=rows.slice(0,i), target=rows[i]; evaluatedDraws++;
 for(let pos=0;pos<5;pos++){
  const hist=prior.map(r=>r.digits[pos]);
  const legacy=calculateLegacyPools(hist.map(d=>({win:[d]})),size);
  const research=Object.fromEntries(methods.map(m=>[m,buildResearchPool(hist,m,size,150)]));
  const pools:Record<string,number[]>={...legacy,...research};
  const zByDigit=Array.from({length:10},(_,d)=>prior.slice(-20).filter(r=>r.digits[pos]===d).length);
  for(const [poolId,nums] of Object.entries(pools)){
   if(!Array.isArray(nums)||!nums.length) continue;
   const maxZ=Math.max(1,...nums.map(n=>zByDigit[n]??0));
   for(const digit of nums){
    const z=zByDigit[digit]??0, ratio=Math.max(0,Math.min(1,z/maxZ));
    const color=colors.find(c=>ratio>=c.min)!.name;
    const hit=target.digits[pos]===digit?1:0;
    const key=poolId+"|R"+(pos+1)+"|"+color;
    const a=get(key);a.n++;a.hits+=hit;a.zSum+=z;
    const zk=String(z);a.byZ[zk]??={n:0,hits:0};a.byZ[zk].n++;a.byZ[zk].hits+=hit;
   }
  }
 }
}
const wilson=(h:number,n:number)=>{if(!n)return [null,null];const z=1.959963984540054,p=h/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,m=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/d;return [c-m,c+m];};
const records=[...acc.entries()].map(([key,a])=>{const [pool,position,color]=key.split("|");const [lo,hi]=wilson(a.hits,a.n);return {pool,position,color,n:a.n,hits:a.hits,hitRate:a.hits/a.n,ci95:[lo,hi],meanPrior20Count:a.zSum/a.n,byRawCount:Object.entries(a.byZ).map(([z,v])=>({prior20Count:Number(z),...v,hitRate:v.hits/v.n}))};}).sort((a,b)=>a.pool.localeCompare(b.pool)||a.position.localeCompare(b.position)||colors.findIndex(c=>c.name===a.color)-colors.findIndex(c=>c.name===b.color));
const summary={generatedAt:new Date().toISOString(),source:csvPath,draws:rows.length,firstDraw:rows[0]?.drawId,lastDraw:rows.at(-1)?.drawId,ignoredFields:["ID"],poolSize:size,minTrain,sampleLimit,sampledTargets:indices.length,firstTarget:rows[indices[0]]?.drawId,lastTarget:rows[indices.at(-1)??0]?.drawId,evaluatedDraws,contourDefinition:"For each target draw and position, count each digit in the prior 20 draws; within each pool×position compute maxZ=max(1,max(count among pool digits)); ratio=count/maxZ; apply UI thresholds unchanged.",thresholds:colors.map(c=>({color:c.name,minRatio:c.min})),records,limitations:["Walk-forward reconstruction on evenly spaced chronological targets from canonical history; not a previously frozen prospective forecast ledger.","Each draw contributes multiple pool/digit observations; observations are dependent. Treat pooled intervals as descriptive, not independent-sample inference.","Color is a deterministic transformation of prior-20 frequency; the comparison must test whether pool-relative normalization adds information beyond that raw count."]};
await mkdir(outDir,{recursive:true});
await writeFile(resolve(outDir,"latest.json"),JSON.stringify(summary,null,2)+"\n");
const md=["# Contorno Z — validación walk-forward","",`- Histórico: ${rows.length} sorteos (#${rows[0]?.drawId}–#${rows.at(-1)?.drawId})`,`- Pool size: ${size}; entrenamiento mínimo: ${minTrain}; objetivos muestreados: ${evaluatedDraws}/${eligible.length} (máximo ${sampleLimit})`,`- Primer/último objetivo: #${summary.firstTarget}–#${summary.lastTarget}`,"- ID ignorado; solo CONCURSO y R1–R5.","- maxZ recalculado por pool y posición, sin cambios en umbrales.","","| Pool | Posición | Color | Observaciones | Aciertos | Tasa | IC95% descriptivo | Conteo medio previo (20) |","|---|---:|---|---:|---:|---:|---:|---:|",...records.map(r=>`| ${r.pool} | ${r.position} | ${r.color} | ${r.n} | ${r.hits} | ${(100*r.hitRate).toFixed(2)}% | ${r.ci95.map(v=>v===null?"n/d":(100*v).toFixed(2)+"%").join("–")} | ${r.meanPrior20Count.toFixed(3)} |`),"","## Limitaciones",...summary.limitations.map(x=>"- "+x)].join("\n")+"\n";
await writeFile(resolve(outDir,"latest.md"),md);
console.log(md);
