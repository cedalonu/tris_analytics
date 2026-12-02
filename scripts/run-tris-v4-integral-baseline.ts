import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { buildV4Report } from "../src/HybridV4Panel";

const csvPath=process.argv[2]??"data/canonical/Tris.csv";
const raw=await readFile(csvPath,"utf8");
const lines=raw.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
const headers=lines[0].split(",").map(x=>x.trim().toUpperCase());
const col=(name:string)=>headers.indexOf(name);
for(const name of ["CONCURSO","R1","R2","R3","R4","R5"])if(col(name)<0)throw new Error("Falta columna "+name);
const draws=lines.slice(1).map(line=>{
 const cells=line.split(",");
 return {drawId:Number(cells[col("CONCURSO")]),date:cells[col("FECHA")]??"",digits:["R1","R2","R3","R4","R5"].map(k=>Number(cells[col(k)]))};
}).filter(d=>Number.isInteger(d.drawId)&&d.digits.every(x=>Number.isInteger(x)&&x>=0&&x<=9));
const report=buildV4Report(draws,3,5,5000);
if(!report)throw new Error("No se pudo reconstruir V4: historial insuficiente.");
const rows=report.backtest,n=rows.length;
const distribution=Array.from({length:6},(_,hits)=>{const count=rows.filter(r=>r.hits===hits).length;return {hits,draws:count,percent:100*count/n};});
const integral=rows.filter(r=>r.hits===5).length;
const byPosition=[0,1,2,3,4].map(p=>{const hits=rows.filter(r=>r.candidates[p]?.includes(r.actual[p])).length;return {position:"R"+(p+1),hits,percent:100*hits/n};});
const result={method:"V4 frozen, five prospects per position; integral hit iff all five actual digits belong to their matching candidate lists",candidateCountPerPosition:5,rankListLength:10,source:csvPath,sha256:createHash("sha256").update(raw).digest("hex"),datasetDraws:draws.length,evaluationDraws:n,firstDraw:rows[0]?.drawId,lastDraw:rows.at(-1)?.drawId,poolSize:3,budget:5,integralHits:integral,integralPercent:100*integral/n,byPosition,distribution};
await mkdir("reports/v4-integral-baseline",{recursive:true});
await writeFile("reports/v4-integral-baseline/latest.json",JSON.stringify(result,null,2)+"\n");
const md=[
"# V4 - baseline de acierto integral","",
"- Fuente: "+csvPath,
"- SHA-256: "+result.sha256,
"- Concursos válidos en histórico: "+draws.length,
"- Ventana evaluada: "+n+" sorteos (#"+result.firstDraw+" a #"+result.lastDraw+")",
"- Configuración: V4 congelado; pool 3; cinco prospectos por posición",
"- Definición: integral = los cinco dígitos reales están incluidos en sus respectivas listas.",
"",
"## Resultado integral","",
"| Métrica | Resultado |","|---|---:|",
"| Aciertos integrales | "+integral+"/"+n+" |",
"| Porcentaje integral | "+result.integralPercent.toFixed(2)+"% |","",
"## Acierto por posición","",
"| Posición | Aciertos | Porcentaje |","|---|---:|",
...byPosition.map(x=>"| "+x.position+" | "+x.hits+"/"+n+" | "+x.percent.toFixed(2)+"% |"),
"",
"## Distribución de aciertos por sorteo","",
"| Posiciones cubiertas | Sorteos | Porcentaje |","|---:|---:|---:|",
...distribution.map(x=>"| "+x.hits+"/5 | "+x.draws+" | "+x.percent.toFixed(2)+"% |"),
"",
"## Salvaguardas","",
"- Procesamiento cronológico; cada sorteo objetivo se excluye de su historial.",
"- R1 reconstruye la selección de motores usando solo resultados anteriores.",
"- R2-R5 conservan la configuración activa de V4.",
"- No se optimiza V4 ni se usa el resultado objetivo para generar prospectos."
].join("\n");
await writeFile("reports/v4-integral-baseline/latest.md",md+"\n");
console.log(JSON.stringify(result,null,2));
