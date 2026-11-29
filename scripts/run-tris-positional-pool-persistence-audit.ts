#!/usr/bin/env tsx
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import type {PositionalPoolNullComparisonReport} from "../src/research/positional-pool-null-comparison";
import type {PositionalPoolTemporalSplitReport} from "../src/research/positional-pool-temporal-split";
import {auditPositionalPoolPersistence} from "../src/research/positional-pool-persistence-audit";
const nullPath=resolve(process.argv[2]??"reports/positional-pool-null-comparison/latest.json");
const temporalPath=resolve(process.argv[3]??"reports/positional-pool-temporal-split/latest.json");
const [nRaw,tRaw]=await Promise.all([readFile(nullPath,"utf8"),readFile(temporalPath,"utf8")]);
const nullReport=JSON.parse(nRaw) as PositionalPoolNullComparisonReport;
const temporalReport=JSON.parse(tRaw) as PositionalPoolTemporalSplitReport;
if(!Array.isArray(nullReport.groups)||!Array.isArray(temporalReport.groups))throw new Error("input reports must contain groups arrays");
const report=auditPositionalPoolPersistence(nullReport,temporalReport);
const dir=resolve("reports/positional-pool-persistence-audit");await mkdir(dir,{recursive:true});
const generatedAt=new Date().toISOString();
await writeFile(resolve(dir,"latest.json"),JSON.stringify({generatedAt,nullInput:nullPath,temporalInput:temporalPath,...report},null,2)+"\n","utf8");
const fmt=(c:Record<string,number>)=>Object.entries(c).map(([k,v])=>k+": "+v).join(" · ");
const md=["# Auditoría de persistencia de desviaciones posicionales","",
"- Comparación nula: "+nullPath,"- División temporal: "+temporalPath,
"- Filas enlazadas: "+report.totalRows,"",
"## Resultado global","",
...Object.entries(report.counts).map(([k,v])=>"- "+k+": **"+v+"**"),"",
"## Por métrica","",
"| Métrica | Persistente | No persistente | No fuera de ambos nulos | Insuficiente |",
"|---|---:|---:|---:|---:|",
...report.byMetric.map(x=>"| "+x.metric+" | "+x.counts["null-deviation-persistent"]+" | "+x.counts["null-deviation-not-persistent"]+" | "+x.counts["not-outside-dual-null"]+" | "+x.counts["insufficient-or-unmatched"]+" |"),"",
"## Por método","",
"| Método | Persistente | No persistente | No fuera de ambos nulos | Insuficiente |",
"|---|---:|---:|---:|---:|",
...report.byMethod.map(x=>"| "+x.method+" | "+x.counts["null-deviation-persistent"]+" | "+x.counts["null-deviation-not-persistent"]+" | "+x.counts["not-outside-dual-null"]+" | "+x.counts["insufficient-or-unmatched"]+" |"),"",
"## Por posición","",
"| Posición | Persistente | No persistente | No fuera de ambos nulos | Insuficiente |",
"|---|---:|---:|---:|---:|",
...report.byPosition.map(x=>"| R"+(x.position+1)+" | "+x.counts["null-deviation-persistent"]+" | "+x.counts["null-deviation-not-persistent"]+" | "+x.counts["not-outside-dual-null"]+" | "+x.counts["insufficient-or-unmatched"]+" |"),"",
"## Por tamaño de pool","",
"| Tamaño | Persistente | No persistente | No fuera de ambos nulos | Insuficiente |",
"|---:|---:|---:|---:|---:|",
...report.byPoolSize.map(x=>"| "+x.poolSize+" | "+x.counts["null-deviation-persistent"]+" | "+x.counts["null-deviation-not-persistent"]+" | "+x.counts["not-outside-dual-null"]+" | "+x.counts["insufficient-or-unmatched"]+" |"),"",
"## Casos persistentes","",
"| Régimen | Posición | Método | Pool | Métrica | Correlación 1ª mitad | Correlación 2ª mitad |",
"|---|---:|---|---:|---|---:|---:|",
...report.rows.filter(r=>r.persistenceStatus==="null-deviation-persistent").map(r=>"| "+r.regimeId+" | R"+(r.position+1)+" | "+r.method+" | "+r.poolSize+" | "+r.metric+" | "+r.discoveryCorrelation!.toFixed(3)+" | "+r.validationCorrelation!.toFixed(3)+" |"),"",
"## Limitaciones",...report.limitations.map(x=>"- "+x)].join("\n")+"\n";
await writeFile(resolve(dir,"latest.md"),md,"utf8");console.log(md);
