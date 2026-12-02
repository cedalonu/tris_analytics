import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {importTrisCsv} from "../src/research/data-adapter";
import {buildV4Report} from "../src/HybridV4Panel";

const file=process.argv[2]??"data/canonical/Tris.csv";
const raw=await readFile(file,"utf8"),parsed=importTrisCsv(raw);
if(parsed.validation.errors.length||parsed.validation.warnings.some(x=>x.startsWith("draw gap ")))throw Error("Canonical CSV inválido o con saltos.");
const draws=[...parsed.validation.valid].sort((a,b)=>a.drawId-b.drawId);
const report=buildV4Report(draws as any,3,5,300) as any;
if(!report)throw Error("No se pudo construir V4.");
const byId=new Map(draws.map((d:any,i:number)=>[d.drawId,i]));
const rows=(report.backtest as any[]).map(row=>({...row,idx:byId.get(row.drawId)}));
if(rows.some(r=>r.idx===undefined||r.rankings.some((x:number[])=>x.length<10)))throw Error("Ranking V4 incompleto.");
const n=rows.length,trainSize=100,testSize=40;
if(n<trainSize+testSize*3)throw Error("Se requieren al menos 220 sorteos evaluables.");
const window=100;
type Config={id:string;pair:number;triple:number};
const configs:Config[]=[
 {id:"V4_BASE",pair:0,triple:0},
 {id:"PAR_050",pair:.5,triple:0},
 {id:"TERCIA_050",pair:0,triple:.5},
 {id:"MIXTO_050",pair:.5,triple:.5}
];
const z=(a:number[])=>{const m=a.reduce((x,y)=>x+y,0)/a.length,v=a.reduce((x,y)=>x+(y-m)**2,0)/a.length,sd=Math.sqrt(v)||1;return a.map(x=>(x-m)/sd);};
const occurrences=new Map<string,Map<string,Array<{j:number,digit:number}>>>();
for(let pos=0;pos<5;pos++)for(const len of [2,3] as const){
 const full=draws.map((d:any)=>d.digits[pos]),map=new Map<string,Array<{j:number,digit:number}>>();
 for(let j=len;j<full.length;j++){const k=full.slice(j-len,j).join("");const a=map.get(k)??[];a.push({j,digit:full[j]});map.set(k,a);}
 occurrences.set(pos+":"+len,map);
}
const ctxCache=new Map<string,string>(),scoreCache=new Map<string,number>();
function contextScore(idx:number,pos:number,digit:number,len:2|3){
 const cacheKey=idx+":"+pos+":"+digit+":"+len;
 const cached=scoreCache.get(cacheKey);if(cached!==undefined)return cached;
 const ck=idx+":"+pos+":"+len;let context=ctxCache.get(ck);
 if(context===undefined){context=idx<len?"":draws.slice(idx-len,idx).map((d:any)=>d.digits[pos]).join("");ctxCache.set(ck,context);}
 if(!context)return 0;
 const list=occurrences.get(pos+":"+len)?.get(context)??[];
 let total=0,hit=0;
 for(let k=list.length-1;k>=0;k--){const item=list[k];if(item.j>=idx)continue;if(item.j<idx-window)break;total++;if(item.digit===digit)hit++;}
 const value=(hit+.1)/(total+1);scoreCache.set(cacheKey,value);return value;
}
function ranked(row:any,pos:number,cfg:Config){
 const base=row.rankings[pos].slice(0,10);if(cfg.pair===0&&cfg.triple===0)return base.slice(0,5);
 const ps=z(base.map((d:number)=>contextScore(row.idx,pos,d,2)));
 const ts=z(base.map((d:number)=>contextScore(row.idx,pos,d,3)));
 return base.map((digit:number,i:number)=>({digit,score:(9-i)+cfg.pair*ps[i]+cfg.triple*ts[i],i}))
  .sort((a,b)=>b.score-a.score||a.i-b.i).slice(0,5).map(x=>x.digit);
}
function countHits(sub:any[],pos:number,cfg:Config){let hits=0;for(const r of sub)if(ranked(r,pos,cfg).includes(r.actual[pos]))hits++;return hits;}
function integralHits(sub:any[],chosen:Config[]){let hits=0;for(const r of sub)if(chosen.every((cfg,p)=>ranked(r,p,cfg).includes(r.actual[p])))hits++;return hits;}
const folds:any[]=[];
for(let start=trainSize;start+testSize<=n;start+=testSize){
 const calibration=rows.slice(start-trainSize,start),test=rows.slice(start,start+testSize),selected:Config[]=[];
 const choices:any[]=[];
 for(let pos=0;pos<5;pos++){
  const scored=configs.map(cfg=>({cfg,hits:countHits(calibration,pos,cfg)}));
  scored.sort((a,b)=>b.hits-a.hits||configs.indexOf(a.cfg)-configs.indexOf(b.cfg));
  selected[pos]=scored[0].cfg;
  choices.push({position:"R"+(pos+1),selected:scored[0].cfg.id,calibrationHits:scored[0].hits,calibrationN:calibration.length,all:scored.map(x=>({config:x.cfg.id,hits:x.hits}))});
 }
 const base=Array(5).fill(configs[0]);
 folds.push({fold:folds.length+1,calibration:{n:calibration.length,firstDraw:calibration[0].drawId,lastDraw:calibration.at(-1).drawId},test:{n:test.length,firstDraw:test[0].drawId,lastDraw:test.at(-1).drawId},choices,baseline:{integralHits:integralHits(test,base),byPosition:Array.from({length:5},(_,p)=>({position:"R"+(p+1),hits:countHits(test,p,configs[0])}))},adaptive:{integralHits:integralHits(test,selected),byPosition:Array.from({length:5},(_,p)=>({position:"R"+(p+1),config:selected[p].id,hits:countHits(test,p,selected[p])}))}});
}
const evaluated=folds.reduce((s,f)=>s+f.test.n,0),baseTotal=folds.reduce((s,f)=>s+f.baseline.integralHits,0),adaptiveTotal=folds.reduce((s,f)=>s+f.adaptive.integralHits,0);
const sumPosition=(model:string,p:number)=>folds.reduce((s,f)=>s+f[model].byPosition[p].hits,0);
const output={experiment:"TRIS pair/triple rolling-origin stability by position",sha256:createHash("sha256").update(raw).digest("hex"),validDraws:draws.length,evaluationDraws:n,firstDraw:rows[0].drawId,lastDraw:rows.at(-1).drawId,trainWindow:trainSize,testBlock:testSize,transitionWindow:window,configs,folds,summary:{testedDraws:evaluated,folds:folds.length,baselineIntegralHits:baseTotal,adaptiveIntegralHits:adaptiveTotal,baselinePct:100*baseTotal/evaluated,adaptivePct:100*adaptiveTotal/evaluated,byPosition:Array.from({length:5},(_,p)=>({position:"R"+(p+1),baselineHits:sumPosition("baseline",p),adaptiveHits:sumPosition("adaptive",p)})),selectionFrequency:Object.fromEntries(configs.map(c=>[c.id,folds.reduce((s,f)=>s+f.choices.filter((x:any)=>x.selected===c.id).length,0)]))},method:"Rolling-origin walk-forward. At each fold, each position independently selects among four pre-registered low-complexity configurations using only the immediately preceding 100 evaluation draws; the selected configuration is frozen for the next 40 draws. The next fold then advances 40 draws and repeats. Pair/triple transition probabilities use only the exact prior positional context within the last 100 historical draws. V4 is the baseline and is never changed.",safeguards:["No V4 engine or dashboard changes.","Each position selects its own configuration independently.","Four configurations only; fixed 100-draw transition window; no hyperparameter grid search.","Calibration uses the 100 draws immediately before each test block; no overlap with that block.","All target scores use strictly prior draws only.","Exactly five candidates per position.","This is a ranking experiment, not evidence that lottery outcomes are predictable."]};
await mkdir("reports/pair-triple-stability",{recursive:true});
await writeFile("reports/pair-triple-stability/latest.json",JSON.stringify(output,null,2)+"\n");
const pct=(x:number)=>x.toFixed(2)+"%";
const lines=["# TRIS · estabilidad walk-forward de pares y tercias por posición","","- Sorteos válidos: "+draws.length,"- Evaluación: #"+output.firstDraw+"–#"+output.lastDraw+" ("+n+")","- SHA-256: "+output.sha256,"- Calibración móvil: 100 sorteos; bloque de prueba: 40 sorteos.","- Ventana de memoria para pares/tercias: 100 sorteos.","","## Resultado agregado","","| Modelo | Aciertos integrales | Cobertura |","|---|---:|---:|","| V4 | "+baseTotal+"/"+evaluated+" | "+pct(100*baseTotal/evaluated)+" |","| Adaptativo por posición | "+adaptiveTotal+"/"+evaluated+" | "+pct(100*adaptiveTotal/evaluated)+" |","","## Cobertura por posición","","| Posición | V4 | Adaptativo |","|---|---:|---:|",...Array.from({length:5},(_,p)=>"| R"+(p+1)+" | "+sumPosition("baseline",p)+"/"+evaluated+" | "+sumPosition("adaptive",p)+"/"+evaluated+" |"),"","## Configuración elegida en cada bloque","","| Bloque | Prueba | R1 | R2 | R3 | R4 | R5 | V4 integral | Adaptativo integral |","|---:|---|---|---|---|---|---|---:|---:|",...folds.map(f=>"| "+f.fold+" | #"+f.test.firstDraw+"–#"+f.test.lastDraw+" | "+f.choices.map((x:any)=>x.selected).join(" | ")+" | "+f.baseline.integralHits+"/"+f.test.n+" | "+f.adaptive.integralHits+"/"+f.test.n+" |"),"","## Frecuencia de selección de configuraciones","",...configs.map(c=>"- "+c.id+": "+output.summary.selectionFrequency[c.id]+" selecciones"),"","## Salvaguardas",...output.safeguards.map(x=>"- "+x)].join("\n");
await writeFile("reports/pair-triple-stability/latest.md",lines+"\n");console.log(lines);
