#!/usr/bin/env tsx
/**
 * Candidate-budget curve audit for V2-selected, fixed, and strategy-vote portfolios.
 * Uses the final 50 draws only; vote tie-breaks use strictly prior digit frequency.
 * Random controls use exactly K unique digits per position/draw.
 */
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

type PosRow={position:number;actual:number;candidatesByStrategy:Record<string,number[]>;selected:string[];unionCandidates:number[];unionHit:boolean;fixedPortfolio:string[];fixedUnionHit:boolean;consensusHit:boolean};
type Draw={drawId:number;digits:number[];positions:PosRow[]};
const input=resolve(process.argv[2]??"reports/complementarity-selector-v2/latest.json");
const reps=Number(process.env.TRIS_BUDGET_CURVE_REPS??999),seed=Number(process.env.TRIS_BUDGET_CURVE_SEED??20261130);
if(!Number.isInteger(reps)||reps<199||!Number.isInteger(seed))throw new Error("Set reps >=199 and integer seed.");
const data=JSON.parse(await readFile(input,"utf8")),rows:Draw[]=data.drawEvidence,context:Draw[]=data.trainingContext;
if(!Array.isArray(rows)||rows.length<100||!Array.isArray(context)||context.length<100)throw new Error("V2 report missing chronological evidence/context.");
const labels=["Adaptativa","Continuidad","Transición","Equilibrio","Consenso 14 pools","Mezcla meta-adaptativa"];
const labelToKey=new Map(labels.map((l,i)=>[l,["adaptive","continuity","transition","equilibrium","pool-consensus","mixture"][i]]));
const seedRng=(s:number)=>{let x=s>>>0;return()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};};
const rng=seedRng(seed);
function shuffle<T>(a:T[],r:()=>number){const b=a.slice();for(let i=b.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[b[i],b[j]]=[b[j],b[i]];}return b;}
const evalStart=rows.length-50,evalRows=rows.slice(evalStart);
const methodNames=["V2-selected trio","Fixed trio","All-six vote",...labels.map(x=>"Single: "+x)];
const hitCounts=Object.fromEntries(methodNames.map(m=>[m,Array(11).fill(0)])) as Record<string,number[]>;
const total=evalRows.length*5;
const randomRates:number[][]=Array.from({length:11},()=>Array(reps).fill(0));
const posRates:Record<string,number[][]>=Object.fromEntries(methodNames.map(m=>[m,Array.from({length:11},()=>Array(5).fill(0))]));
for(let i=evalStart;i<rows.length;i++){
 const priorDigits: number[][]=Array.from({length:5},(_,p)=>context.map(d=>d.positions[p].actual).concat(rows.slice(evalStart,i).map(d=>d.positions[p].actual)));
 const draw=rows[i];
 for(let p=0;p<5;p++){
  const pr=draw.positions[p],actual=pr.actual,prev=priorDigits[p];
  const freq=Array(10).fill(0);for(const d of prev)freq[d]++;
  const portfolioVotes=(selected:string[])=>{const votes=Array(10).fill(0);for(const label of selected)for(const d of pr.candidatesByStrategy[label]??[])votes[d]++;return votes;};
  const strategyVote=labels.map(label=>({label,votes:portfolioVotes([label])}));
  const portfolios=[{name:methodNames[0],votes:portfolioVotes(pr.selected)},{name:methodNames[1],votes:portfolioVotes(pr.fixedPortfolio)},{name:methodNames[2],votes:portfolioVotes(labels)},...strategyVote.map(x=>({name:"Single: "+x.label,votes:x.votes}))];
  for(const m of portfolios){
   const ranked=Array.from({length:10},(_,d)=>d).sort((a,b)=>m.votes[b]-m.votes[a]||freq[b]-freq[a]||a-b);
   for(let k=1;k<=10;k++){const covered=ranked.slice(0,k).includes(actual);if(covered){hitCounts[m.name][k]++;posRates[m.name][k][p]++;}}
  }
 }
}
for(let rep=0;rep<reps;rep++){
 for(let k=1;k<=10;k++){
  let hits=0;
  for(const draw of evalRows)for(let p=0;p<5;p++){const actual=draw.positions[p].actual;hits+=shuffle([0,1,2,3,4,5,6,7,8,9],rng).slice(0,k).includes(actual)?1:0;}
  randomRates[k][rep]=hits/total;
 }
}
const pct=(x:number)=>(100*x).toFixed(2)+"%";
const curves=methodNames.map(method=>({method,budgetRows:Array.from({length:10},(_,ix)=>{const k=ix+1,rate=hitCounts[method][k]/total,rand=randomRates[k],mean=rand.reduce((a,b)=>a+b,0)/reps,sorted=rand.slice().sort((a,b)=>a-b),q05=sorted[Math.floor(.05*(reps-1))],q95=sorted[Math.floor(.95*(reps-1))],pUpper=(rand.filter(x=>x>=rate).length+1)/(reps+1);return {budget:k,hitRate:rate,randomMean:mean,randomQ05:q05,randomQ95:q95,differenceVsRandom:rate-mean,pUpper,byPosition:posRates[method][k].map(h=>h/50)};} )}));
const output={method:"tris-complementarity-budget-curves-v1",generatedAt:new Date().toISOString(),source:input,evalDraws:evalRows.length,evalRange:[evalRows[0].drawId,evalRows.at(-1)!.drawId],positionCount:5,repetitions:reps,seed,methods:curves,limitations:["Final 50 draws are a diagnostic holdout, not an independently registered prospective sample.","Digit candidate rank uses strategy vote count; ties break by frequency computed only from prior history, then ascending digit.","Random baseline samples exactly K distinct digits per draw/position; Monte Carlo intervals are descriptive.","Coverage inclusion is not a probability of prize or expected-value measure."]};
const out=resolve("reports/complementarity-budget-curves");await mkdir(out,{recursive:true});await writeFile(resolve(out,"latest.json"),JSON.stringify(output,null,2)+"\n");
const lines=["# TRIS · curvas de cobertura por presupuesto de candidatos","","## Diseño","- Holdout final: "+evalRows.length+" sorteos ("+evalRows[0].drawId+"–"+evalRows.at(-1)!.drawId+"), 250 posiciones.","- Presupuesto K=1…10 dígitos únicos por posición.","- V2 seleccionado, cartera fija, voto de las seis estrategias y estrategias individuales.","- Ranking por votos; empate por frecuencia estrictamente previa y luego dígito ascendente.","- Control aleatorio: "+reps+" réplicas, K exacto, semilla "+seed,"","## Resultados (cobertura vs random matched)","| Método | K | Cobertura | Random promedio | Diferencia | p cola sup. | IC empírico 5–95% random |","|---|---:|---:|---:|---:|---:|---:|",...curves.flatMap(c=>c.budgetRows.map(r=>"| "+c.method+" | "+r.budget+" | "+pct(r.hitRate)+" | "+pct(r.randomMean)+" | "+(r.differenceVsRandom>=0?"+":"")+((r.differenceVsRandom*100).toFixed(2))+" pp | "+pct(r.pUpper)+" | "+pct(r.randomQ05)+"–"+pct(r.randomQ95)+" |")),"","## Limitaciones",...output.limitations.map(x=>"- "+x)].join("\n")+"\n";
await writeFile(resolve(out,"latest.md"),lines);console.log(lines);
