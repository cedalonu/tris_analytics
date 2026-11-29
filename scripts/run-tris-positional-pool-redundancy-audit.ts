#!/usr/bin/env tsx
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import type {PersistenceAuditReport} from "../src/research/positional-pool-persistence-audit";
import {auditPersistentSignalRedundancy} from "../src/research/positional-pool-redundancy-audit";
const input=resolve(process.argv[2]??"reports/positional-pool-persistence-audit/latest.json");
const source=JSON.parse(await readFile(input,"utf8")) as PersistenceAuditReport;
if(!Array.isArray(source.rows))throw new Error("persistence report must contain rows");
const report=auditPersistentSignalRedundancy(source),dir=resolve("reports/positional-pool-redundancy-audit");
await mkdir(dir,{recursive:true});
await writeFile(resolve(dir,"latest.json"),JSON.stringify({generatedAt:new Date().toISOString(),input,...report},null,2)+"\n","utf8");
const md=["# Auditoría de redundancia e inversión de señales persistentes","","- Fuente: "+input,
"- Casos persistentes de origen: "+report.sourcePersistentCases,
"- Casos elegibles (dominant-share-inclusion): "+report.eligibleCases,
"- Umbral: coseno absoluto ≥ "+report.thresholds.minimumAbsoluteCosine+"; error vectorial ≤ "+report.thresholds.maximumVectorError,"",
"## Resultado","",
"- Pares casi duplicados: **"+report.counts.nearDuplicate+"**",
"- Pares inversos/complementarios: **"+report.counts.inverseComplement+"**",
"- Casos elegibles sin pareja clasificada: **"+report.counts.unpaired+"**","",
"## Pares detectados","",
"| Régimen | Posición | Relación | Método A / pool | Método B / pool | Coseno | Error |",
"|---|---:|---|---|---|---:|---:|",
...report.pairs.map(p=>"| "+p.regimeId+" | R"+(p.position+1)+" | "+p.relation+" | "+p.left.method+" / "+p.left.poolSize+" | "+p.right.method+" / "+p.right.poolSize+" | "+p.cosineSimilarity.toFixed(4)+" | "+p.vectorError.toFixed(4)+" |"),
"","## Pares por familia de métodos","","| Pareja | Casi duplicados | Inversos |","|---|---:|---:|",
...report.byMethodPair.map(x=>"| "+x.methods+" | "+x.nearDuplicate+" | "+x.inverseComplement+" |"),
"","## Limitaciones",...report.limitations.map(x=>"- "+x)].join("\n")+"\n";
await writeFile(resolve(dir,"latest.md"),md,"utf8");console.log(md);
