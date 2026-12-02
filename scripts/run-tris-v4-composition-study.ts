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
if(!report)throw new Error("No se pudo reconstruir V4: historial insuficiente.");
const rows=report.backtest,n=rows.length;
const patterns=[
 {id:"TOP5_V4",ranks:[0,1,2,3,4]},
 {id:"DEPTH_1",ranks:[0,1,2,3,5]},
 {id:"DEPTH_2",ranks:[0,1,2,4,6]},
 {id:"HYBRID_DEPTH",ranks:[0,1,3,5,7]},
 {id:"BALANCED_DEPTH",ranks:[0,2,4,6,8]}
] as const;
const splitAt1=Math.floor(n*0.5),splitAt2=Math.floor(n*0.75);
const segments=[{id:"Discovery",rows:rows.slice(0,splitAt1)},{id:"Validation",rows:rows.slice(splitAt1,splitAt2)},{id:"Holdout",rows:rows.slice(splitAt2)}];
const evaluate=(subset:any[],pattern:readonly number[])=>{
 const posHits=[0,0,0,0,0],integral=subset.filter(row=>row.actual.every((digit:number,p:number)=>pattern.every(rank=>row.rankings[p]?.[rank]!==undefined)&&pattern.some(rank=>row.rankings[p]?.[rank]===digit))).length;
 subset.forEach(row=>row.actual.forEach((digit:number,p:number)=>{if(pattern.some(rank=>row.rankings[p]?.[rank]===digit))posHits[p]++;}));
 return {n:subset.length,integralHits:integral,integralPercent:100*integral/subset.length,byPosition:posHits.map((hits,p)=>({position:"R"+(p+1),hits,percent:100*hits/subset.length}))};
};
const patternResults=patterns.map(pattern=>({id:pattern.id,ranks:pattern.ranks,segments:segments.map(s=>({id:s.id,...evaluate(s.rows,pattern.ranks)}))}));
const discovery=segments[0].rows;
const selectedByPosition=[0,1,2,3,4].map(p=>{
 const ranked=patterns.map(pattern=>({id:pattern.id,ranks:pattern.ranks,hits:discovery.filter(row=>pattern.ranks.some(rank=>row.rankings[p]?.[rank]===row.actual[p])).length}));
 ranked.sort((a,b)=>b.hits-a.hits||patterns.findIndex(x=>x.id===a.id)-patterns.findIndex(x=>x.id===b.id));
 return {position:"R"+(p+1),selected:ranked[0].id,ranks:ranked[0].ranks,discoveryHits:ranked[0].hits,discoveryPercent:100*ranked[0].hits/discovery.length};
});
const evaluateSelected=(subset:any[])=>{
 const hits=[0,0,0,0,0];
 let integral=0;
 for(const row of subset){
  let all=true;
  for(let p=0;p<5;p++){const pattern=selectedByPosition[p].ranks;if(pattern.some(rank=>row.rankings[p]?.[rank]===row.actual[p]))hits[p]++;else all=false;}
  if(all)integral++;
 }
 return {n:subset.length,integralHits:integral,integralPercent:100*integral/subset.length,byPosition:hits.map((h,p)=>({position:"R"+(p+1),hits:h,percent:100*h/subset.length}))};
};
const selectedGlobal=patterns.map(pattern=>({id:pattern.id,ranks:pattern.ranks,hits:discovery.filter(row=>row.actual.every((digit:number,p:number)=>pattern.ranks.some(rank=>row.rankings[p]?.[rank]===digit))).length})).sort((a,b)=>b.hits-a.hits||patterns.findIndex(x=>x.id===a.id)-patterns.findIndex(x=>x.id===b.id))[0];
const result={
 method:"Frozen V4 rank lists; fixed rank-depth subsets; chronological 50/25/25 discovery-validation-holdout; no parameter changes",
 source:csvPath,sha256:createHash("sha256").update(raw).digest("hex"),datasetDraws:draws.length,evaluationDraws:n,firstDraw:rows[0]?.drawId,lastDraw:rows.at(-1)?.drawId,
 candidateCountPerPosition:5,rankListLength:10,poolSize:3,budget:5,
 splits:segments.map(s=>({id:s.id,n:s.rows.length,firstDraw:s.rows[0]?.drawId,lastDraw:s.rows.at(-1)?.drawId})),
 patterns:patternResults,
 selectedByPosition,
 perPositionSelected:segments.map(s=>({id:s.id,...evaluateSelected(s.rows)})),
 selectedGlobalPattern:{id:selectedGlobal.id,ranks:selectedGlobal.ranks,discoveryHits:selectedGlobal.hits,discoveryPercent:100*selectedGlobal.hits/discovery.length,segments:segments.map(s=>({id:s.id,...evaluate(s.rows,selectedGlobal.ranks)}))}
};
await mkdir("reports/v4-composition-study",{recursive:true});
await writeFile("reports/v4-composition-study/latest.json",JSON.stringify(result,null,2)+"\n");
const md=["# V4 · estudio de composición de prospectos","",
"- Fuente: "+csvPath,"- SHA-256: "+result.sha256,"- Ventana: "+n+" sorteos (#"+result.firstDraw+"–#"+result.lastDraw+")","- V4 congelado; 5 candidatos por posición; rankings completos de 10 dígitos.","- División cronológica: 50% descubrimiento, 25% validación, 25% holdout.","",
"## Patrones fijos","",
"| Patrón | Rangos del ranking (1–10) | Discovery integral | Validation integral | Holdout integral |",
"|---|---|---:|---:|---:|",
...patternResults.map(p=>"| "+p.id+" | "+p.ranks.map(x=>x+1).join(", ")+" | "+p.segments.map(s=>s.integralHits+"/"+s.n+" ("+s.integralPercent.toFixed(2)+"%)").join(" | ")+" |"),
"","## Selección independiente por posición (solo Discovery)","","| Posición | Patrón seleccionado | Rangos | Discovery |",
"|---|---|---|---:|",
...selectedByPosition.map(x=>"| "+x.position+" | "+x.selected+" | "+x.ranks.map(r=>r+1).join(", ")+" | "+x.discoveryHits+" ("+x.discoveryPercent.toFixed(2)+"%) |"),
"","## Resultado de la combinación por posición","","| Segmento | Integral | R1 | R2 | R3 | R4 | R5 |",
"|---|---:|---:|---:|---:|---:|---:|",
...result.perPositionSelected.map(s=>"| "+s.id+" | "+s.integralHits+"/"+s.n+" ("+s.integralPercent.toFixed(2)+"%) | "+s.byPosition.map(p=>p.percent.toFixed(2)+"%").join(" | ")+" |"),
"","## Control de selección global","","Patrón elegido solo por acierto integral en Discovery: **"+selectedGlobal.id+"** (rangos "+selectedGlobal.ranks.map(r=>r+1).join(", ")+").",
"",
...result.selectedGlobalPattern.segments.map(s=>"- "+s.id+": "+s.integralHits+"/"+s.n+" ("+s.integralPercent.toFixed(2)+"%)").join("\n"),
"","## Lectura metodológica","",
"- La composición cambia qué posiciones del ranking de diez dígitos entran al conjunto de cinco; no cambia ni reentrena los motores V4.",
"- El orden interno de cinco candidatos no altera la métrica de inclusión; se conserva el orden de ranking para trazabilidad.",
"- Los patrones se fijan antes de ver resultados; la selección por posición y global usa Discovery únicamente.",
"- Validation y Holdout son evaluaciones posteriores y no se usan para seleccionar patrones."
].join("\n");
await writeFile("reports/v4-composition-study/latest.md",md+"\n");
console.log(JSON.stringify(result,null,2));
