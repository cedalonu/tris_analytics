import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { buildV4Report } from "../src/HybridV4Panel";

const csvPath=process.argv[2]??"data/canonical/Tris.csv";
const raw=await readFile(csvPath,"utf8");
const lines=raw.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
const headers=lines[0].split(",").map(x=>x.trim().toUpperCase());
const col=(name:string)=>headers.indexOf(name);
for(const name of ["CONCURSO","R1","R2","R3","R4","R5"])if(col(name)<0)throw new Error("Falta columna "+name);
const draws=lines.slice(1).map(line=>{const cells=line.split(",");return {drawId:Number(cells[col("CONCURSO")]),date:cells[col("FECHA")]??"",digits:["R1","R2","R3","R4","R5"].map(k=>Number(cells[col(k)]))};}).filter(d=>Number.isInteger(d.drawId)&&d.digits.every(x=>Number.isInteger(x)&&x>=0&&x<=9));
const report=buildV4Report(draws,3,5,5000);
if(!report)throw new Error("No se pudo reconstruir V4.");
const rows=report.backtest,n=rows.length;
type Pattern = { id: string; ranks: readonly number[] };\nconst patterns: Pattern[]=[
 {id:"TOP5_V4",ranks:[0,1,2,3,4]},
 {id:"DEPTH_1",ranks:[0,1,2,3,5]},
 {id:"DEPTH_2",ranks:[0,1,2,4,6]},
 {id:"HYBRID_DEPTH",ranks:[0,1,3,5,7]},
 {id:"BALANCED_DEPTH",ranks:[0,2,4,6,8]}
];
const split1=Math.floor(n*.5),split2=Math.floor(n*.75);
const segments=[{id:"Discovery",start:0,end:split1},{id:"Validation",start:split1,end:split2},{id:"Holdout",start:split2,end:n}];
const windows=[20,50,100];
function runWindow(window:number){
 const selected:string[][]=[];
 const selectedRanks:number[][][]=[];
 const rowHits:boolean[][]=[];
 for(let i=0;i<n;i++){
  const choices:string[]=[],ranks:number[][]=[];
  for(let p=0;p<5;p++){
   let best=patterns[0],bestHits=-1;
   const from=Math.max(0,i-window);
   for(const pattern of patterns){
    let hits=0;
    for(let j=from;j<i;j++)if(pattern.ranks.some(rank=>rows[j].rankings[p]?.[rank]===rows[j].actual[p]))hits++;
    if(hits>bestHits){best=pattern;bestHits=hits;}
   }
   choices.push(best.id);ranks.push([...best.ranks]);
  }
  selected.push(choices);selectedRanks.push(ranks);
  rowHits.push(rows[i].actual.map((digit:number,p:number)=>ranks[p].some(rank=>rows[i].rankings[p]?.[rank]===digit)));
 }
 const evaluate=(start:number,end:number)=>{
  let integral=0;const pos=[0,0,0,0,0],counts=Object.fromEntries(patterns.map(p=>[p.id,0]));
  for(let i=start;i<end;i++){
   if(rowHits[i].every(Boolean))integral++;
   rowHits[i].forEach((hit,p)=>{if(hit)pos[p]++;});
   selected[i].forEach(id=>counts[id]++);
  }
  const size=end-start;
  return {n:size,integralHits:integral,integralPercent:100*integral/size,byPosition:pos.map((hits,p)=>({position:"R"+(p+1),hits,percent:100*hits/size})),selectionCounts:counts};
 };
 const fixed=(start:number,end:number)=>{
  let integral=0;const pos=[0,0,0,0,0];
  for(let i=start;i<end;i++){
   let all=true;
   for(let p=0;p<5;p++){const hit=patterns[0].ranks.some(rank=>rows[i].rankings[p]?.[rank]===rows[i].actual[p]);if(hit)pos[p]++;else all=false;}
   if(all)integral++;
  }
  const size=end-start;
  return {n:size,integralHits:integral,integralPercent:100*integral/size,byPosition:pos.map((hits,p)=>({position:"R"+(p+1),hits,percent:100*hits/size}))};
 };
 return {window,segments:segments.map(s=>({id:s.id,adaptive:evaluate(s.start,s.end),fixedTop5:fixed(s.start,s.end)}))};
}
const results=windows.map(runWindow);
const discoveryResult=results.map(r=>({window:r.window,integralHits:r.segments[0].adaptive.integralHits,integralPercent:r.segments[0].adaptive.integralPercent}));
discoveryResult.sort((a,b)=>b.integralHits-a.integralHits||a.window-b.window);
const chosenWindow=discoveryResult[0].window;
const chosen=results.find(r=>r.window===chosenWindow)!;
const result={
 method:"Causal rolling composition selector; at each draw choose per-position rank-depth pattern using only previous outcomes; fixed V4 rankings; discovery-selected rolling window; no V4 retraining",
 source:csvPath,sha256:createHash("sha256").update(raw).digest("hex"),datasetDraws:draws.length,evaluationDraws:n,firstDraw:rows[0]?.drawId,lastDraw:rows.at(-1)?.drawId,
 candidateCountPerPosition:5,rankListLength:10,patterns:patterns.map(p=>({id:p.id,ranks:p.ranks.map(x=>x+1)})),
 split:segments.map(s=>({id:s.id,n:s.end-s.start,firstDraw:rows[s.start]?.drawId,lastDraw:rows[s.end-1]?.drawId})),
 rollingWindows:results,
 windowSelection:{criterion:"highest Discovery integral count; ties choose shorter window",discoveryRanking:discoveryResult,selectedWindow:chosenWindow,selectedSegments:chosen.segments},
 safeguards:["The selector uses only rows strictly earlier than the target draw.","All five patterns and all three rolling windows are predeclared.","The rolling window is selected using Discovery only; Validation and Holdout are not used to select it.","V4 engines, rankings, and candidate budget remain unchanged."]
};
await mkdir("reports/v4-adaptive-composition",{recursive:true});
await writeFile("reports/v4-adaptive-composition/latest.json",JSON.stringify(result,null,2)+"\n");
const md=[
"# V4 · composición adaptativa walk-forward","",
"- Fuente: "+csvPath,"- SHA-256: "+result.sha256,"- Ventana: "+n+" sorteos (#"+result.firstDraw+"–#"+result.lastDraw+")",
"- V4 congelado; 5 prospectos por posición; ranking de 10 dígitos.",
"- Selector: en cada sorteo elige por posición el patrón con mejor cobertura histórica reciente, usando exclusivamente sorteos anteriores.",
"- Ventanas candidatas: 20, 50 y 100; se elige una sola con Discovery.",
"",
"## Comparación por ventana","",
"| Ventana | Segmento | Adaptativa integral | TOP5 fijo | Adaptativa por posición |",
"|---:|---|---:|---:|---|",
...results.flatMap(r=>r.segments.map(s=>"| "+r.window+" | "+s.id+" | "+s.adaptive.integralHits+"/"+s.adaptive.n+" ("+s.adaptive.integralPercent.toFixed(2)+"%) | "+s.fixedTop5.integralHits+"/"+s.fixedTop5.n+" ("+s.fixedTop5.integralPercent.toFixed(2)+"%) | "+s.adaptive.byPosition.map(p=>p.percent.toFixed(2)+"%").join(" · ")+" |")),
"",
"## Selección congelada tras Discovery","",
"Ventana elegida: **"+chosenWindow+" sorteos**.",
"",
"| Segmento | Adaptativa | TOP5 fijo | Diferencia |",
"|---|---:|---:|---:|",
...chosen.segments.map(s=>"| "+s.id+" | "+s.adaptive.integralHits+"/"+s.adaptive.n+" ("+s.adaptive.integralPercent.toFixed(2)+"%) | "+s.fixedTop5.integralHits+"/"+s.fixedTop5.n+" ("+s.fixedTop5.integralPercent.toFixed(2)+"%) | "+(s.adaptive.integralPercent-s.fixedTop5.integralPercent>=0?"+":"")+(s.adaptive.integralPercent-s.fixedTop5.integralPercent).toFixed(2)+" pp |"),
"",
"## Salvaguardas","",
...result.safeguards.map(x=>"- "+x),
"",
"El selector es experimental. Solo se considerará una mejora si Validation y Holdout muestran una ventaja consistente frente a TOP5 fijo."
].join("\n");
await writeFile("reports/v4-adaptive-composition/latest.md",md+"\n");
console.log(JSON.stringify(result,null,2));
