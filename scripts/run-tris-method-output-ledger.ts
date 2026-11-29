#!/usr/bin/env tsx
/** Append-only prospective ledger: seven deterministic methods plus seven legacy pools. */
import {readFile,appendFile,mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {importTrisCsv} from "../src/research/data-adapter";
import {createDrawSnapshot,resolveSnapshot,type DrawSnapshot,type ResolvedOutput} from "../src/research/output-ledger";
import {calculateLegacyPools} from "../src/research/legacy-pool-engine";
import type {Digit} from "../src/research-core";

const csvPath=process.argv[2],outDir=resolve(process.argv[3]??"data/method-output-ledger");
if(!csvPath){console.error("Usage: npm run research:method-output-ledger -- <Tris.csv> [output-dir]");process.exit(2);}
const csv=await readFile(resolve(csvPath),"utf8"),sourceSha256=createHash("sha256").update(csv).digest("hex");
const imported=importTrisCsv(csv);
if(imported.validation.errors.length)throw new Error("CSV inválido: "+imported.validation.errors.slice(0,10).join("; "));
if(imported.validation.warnings.some(w=>w.startsWith("draw gap ")))throw new Error("Histórico con huecos: se detiene para no resolver sorteos faltantes.");
const draws=imported.validation.valid;
if(draws.length<30)throw new Error("Se requieren al menos 30 sorteos validados.");
await mkdir(outDir,{recursive:true});
const snapshotsPath=resolve(outDir,"snapshots.jsonl"),resultsPath=resolve(outDir,"resolutions.jsonl");
async function readLines<T>(path:string):Promise<T[]>{try{return (await readFile(path,"utf8")).split(/(?:\r?\n|\\n)/).filter(Boolean).map(x=>JSON.parse(x) as T);}catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return [];throw e;}}
const snapshots=await readLines<DrawSnapshot>(snapshotsPath),resolutions=await readLines<ResolvedOutput>(resultsPath);
const resolvedKeys=new Set(resolutions.map(r=>r.targetDrawId+"|"+r.outputId));
const actualById=new Map(draws.map(d=>[d.drawId,d]));
const newResolutions:ResolvedOutput[]=[];
for(const snapshot of snapshots){
 const actual=actualById.get(snapshot.targetDrawId);if(!actual)continue;
 for(const output of snapshot.outputs){
  const key=snapshot.targetDrawId+"|"+output.id;if(resolvedKeys.has(key))continue;
  newResolutions.push(...resolveSnapshot({...snapshot,outputs:[output]},actual.digits).map(r=>({...r,resolvedAt:new Date().toISOString()})));
  resolvedKeys.add(key);
 }
}
if(newResolutions.length)await appendFile(resultsPath,newResolutions.map(x=>JSON.stringify(x)).join("\n")+"\n");
const targetDrawId=draws.at(-1)!.drawId+1;
const alreadyFrozen=snapshots.some(s=>s.targetDrawId===targetDrawId);
let newSnapshot:DrawSnapshot|undefined;
if(!alreadyFrozen){
 const legacyPools:Record<"final"|"p2"|"p3"|"p4"|"p5"|"p6"|"p7",Digit[][]>={final:[],p2:[],p3:[],p4:[],p5:[],p6:[],p7:[]};
 for(let pos=0;pos<5;pos++){
  const positionHistory=draws.map(d=>({win:[d.digits[pos]]}));
  const pools=calculateLegacyPools(positionHistory,6);
  (Object.keys(legacyPools) as (keyof typeof legacyPools)[]).forEach(key=>legacyPools[key].push(pools[key] as Digit[]));
 }
 newSnapshot=createDrawSnapshot({draws,targetDrawId,poolSize:6,windowSize:150,legacyPoolSize:6,legacyWindowSize:50,legacyPools,sourceSha256});
 await appendFile(snapshotsPath,JSON.stringify(newSnapshot)+"\n");
}
const latest={
 schema:"tris-method-output-ledger-status-v1",generatedAt:new Date().toISOString(),sourceSha256,
 latestDrawId:draws.at(-1)!.drawId,targetDrawId,
 snapshots:snapshots.length+(newSnapshot?1:0),outputsPerSnapshot:14,methodsPerSnapshot:7,legacyPoolsPerSnapshot:7,
 newlyFrozenOutputs:newSnapshot?.outputs.length??0,newlyResolvedOutputs:newResolutions.length,
 resolvedOutputs:resolutions.length+newResolutions.length,
 pendingOutputs:(snapshots.length+(newSnapshot?1:0))*14-(resolutions.length+newResolutions.length),
 note:"Each snapshot contains fourteen independent positional outputs: seven deterministic structural, momentum and cycle methods and seven existing Final/Pool2-Pool7 pools. All are resolved against the official draw."
};
await writeFile(resolve(outDir,"latest.json"),JSON.stringify(latest,null,2)+"\n");
console.log(JSON.stringify(latest,null,2));
