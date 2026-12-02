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
const n=rows.length,disc=Math.floor(n*.5),valEnd=Math.floor(n*.75);
if(n<120)throw Error("Se requieren al menos 120 sorteos de evaluación.");
const phases=[{id:"Discovery",s:0,e:disc},{id:"Validation",s:disc,e:valEnd},{id:"Holdout",s:valEnd,e:n}];
const windows=[10,25,50,100,200]; // fixed recent-history windows; no exponential decay
const weights=[0,0.25,0.5,1];
const z=(a:number[])=>{const m=a.reduce((x,y)=>x+y,0)/a.length,v=a.reduce((x,y)=>x+(y-m)**2,0)/a.length,sd=Math.sqrt(v)||1;return a.map(x=>(x-m)/sd);};
const occurrenceCache=new Map<string,Map<string,Array<{j:number,digit:number}>>>();
const targetContextCache=new Map<string,string>();
function contextScore(idx:number,pos:number,digit:number,len:2|3,window:number){
 const contextKey=idx+":"+pos+":"+len;
 let context=targetContextCache.get(contextKey);
 if(context===undefined){context=idx<len?"":draws.slice(idx-len,idx).map((d:any)=>d.digits[pos]).join("");targetContextCache.set(contextKey,context);}
 if(!context)return 0;
 const key=pos+":"+len;
 let contexts=occurrenceCache.get(key);
 if(!contexts){
  contexts=new Map();
  const full=draws.map((d:any)=>d.digits[pos]);
  for(let j=len;j<full.length;j++){
   const k=full.slice(j-len,j).join("");
   const list=contexts.get(k)??[];list.push({j,digit:full[j]});contexts.set(k,list);
  }
  occurrenceCache.set(key,contexts);
 }
 const list=contexts.get(context)??[];
 let total=0,hit=0;
 for(const item of list){
  if(item.j>=idx)break;
  if(item.j<idx-window)continue;
  total+=1;if(item.digit===digit)hit+=1;
 }
 return (hit+0.1)/(total+1);
}
type Config={pair:number;triple:number;window:number};
function ranked(row:any,pos:number,cfg:Config){
 const base=row.rankings[pos].slice(0,10),idx=row.idx;
 if(cfg.pair===0&&cfg.triple===0)return base.slice(0,5);
 const pair=z(base.map((d:number)=>contextScore(idx,pos,d,2,cfg.window)));
 const triple=z(base.map((d:number)=>contextScore(idx,pos,d,3,cfg.window)));
 return base.map((digit:number,i:number)=>({digit,score:(9-i)+cfg.pair*pair[i]+cfg.triple*triple[i],i}))
  .sort((a,b)=>b.score-a.score||a.i-b.i).slice(0,5).map(x=>x.digit);
}
const grid:Config[]=[];
for(const pair of weights)for(const triple of weights)for(const window of windows)if(pair+triple>0)grid.push({pair,triple,window});
const fixed:Config[]=[{pair:0,triple:0,window:50},...windows.flatMap(window=>[{pair:1,triple:0,window},{pair:0,triple:1,window},{pair:.5,triple:.5,window}])];
function hitCount(sub:any[],pos:number,cfg:Config){return sub.reduce((s,r)=>s+Number(r.candidates[pos].includes(r.actual[pos])),0);}
const selected:Config[]=[];
const tuning:any[]=[];
for(let pos=0;pos<5;pos++){
 let best={cfg:{pair:0,triple:0,window:50} as Config,hits:hitCount(rows.slice(0,disc),pos,{pair:0,triple:0,window:50})};
 for(const cfg of grid){const h=rows.slice(0,disc).reduce((s,r)=>s+Number(ranked(r,pos,cfg).includes(r.actual[pos])),0);if(h>best.hits){best={cfg,hits:h};}}
 selected[pos]=best.cfg;
 tuning.push({position:"R"+(pos+1),discoveryN:disc,baselineHits:hitCount(rows.slice(0,disc),pos,{pair:0,triple:0,window:50}),selectedHits:best.hits,selectedRate:best.hits/disc,config:best.cfg,gridSize:grid.length});
}
function evalConfig(sub:any[],pos:number,cfg:Config){
 let h=0;for(const r of sub){const p=ranked(r,pos,cfg);if(p.includes(r.actual[pos]))h++;}
 return {hits:h,n:sub.length,pct:100*h/sub.length};
}
function evaluatePhase(sub:any[],cfgs:Config[]){
 const byPosition=cfgs.map((cfg,p)=>({position:"R"+(p+1),...evalConfig(sub,p,cfg)}));
 const integral=sub.filter(r=>cfgs.every((cfg,p)=>ranked(r,p,cfg).includes(r.actual[p]))).length;
 return {n:sub.length,integralHits:integral,integralPct:100*integral/sub.length,byPosition};
}
const variants=fixed.map(cfg=>({id:"P"+cfg.pair+"_T"+cfg.triple+"_HL"+cfg.window,cfg}));
const variantResults=variants.map(v=>({id:v.id,phases:phases.map(p=>({phase:p.id,byPosition:Array.from({length:5},(_,pos)=>({position:"R"+(pos+1),...evalConfig(rows.slice(p.s,p.e),pos,v.cfg)})),integralHits:rows.slice(p.s,p.e).filter(r=>Array.from({length:5},(_,pos)=>ranked(r,pos,v.cfg).includes(r.actual[pos])).every(Boolean)).length}))}));
const output={experiment:"TRIS positional pair/triple rolling-window rerank screen",sha256:createHash("sha256").update(raw).digest("hex"),validDraws:draws.length,evaluationDraws:n,firstDraw:rows[0].drawId,lastDraw:rows.at(-1).drawId,candidatesPerPosition:5,baseRankingDepth:10,phases:phases.map(p=>({phase:p.id,n:p.e-p.s,firstDraw:rows[p.s].drawId,lastDraw:rows[p.e-1].drawId})),method:"For each position independently, score only the top-10 V4 candidates using historical transitions counted only inside a fixed recent-history window after the exact previous 2-digit or 3-digit positional context; blend standardized pair/triple scores with frozen V4 rank points. Optimize pair weight, triple weight and window size on Discovery only; freeze each position's own configuration for later phases.",tuning,selectedConfigs:selected,selectedByPosition:phases.map(p=>({phase:p.id,baseline:evaluatePhase(rows.slice(p.s,p.e),Array(5).fill({pair:0,triple:0,window:50})),positionSpecific:evaluatePhase(rows.slice(p.s,p.e),selected)})),commonConfigResults:variantResults,safeguards:["No V4 engine or dashboard changes; only reorders each position's existing V4 top ten.","All configurations are tuned separately for each position on Discovery; no shared position rule is imposed.","Only strictly prior draws contribute to each target score; no future leakage.","Exactly five candidates per position in every comparison.","The Discovery-selected configuration is frozen for Validation and Holdout.","This is a ranking experiment, not evidence that lottery outcomes are predictable."]};
const dir="reports/pair-triple-window";await mkdir(dir,{recursive:true});await writeFile(dir+"/latest.json",JSON.stringify(output,null,2)+"\n");
const pct=(x:number)=>x.toFixed(2)+"%";
const lines=["# TRIS · rolling-window de pares y tercias por posición","","- Sorteos válidos: "+draws.length,"- Evaluación: #"+output.firstDraw+"–#"+output.lastDraw+" ("+n+")","- SHA-256: "+output.sha256,"- Top 10 V4 reordenado; siempre 5 candidatos por posición.","","## Configuración aprendida independientemente por posición","","| Posición | Peso par | Peso tercia | Ventana | Discovery | Base Discovery |","|---|---:|---:|---:|---:|---:|",...tuning.map(x=>"| "+x.position+" | "+x.config.pair+" | "+x.config.triple+" | "+x.config.window+" | "+x.selectedHits+"/"+disc+" ("+pct(100*x.selectedRate)+") | "+x.baselineHits+"/"+disc+" |"),"","## Evaluación temporal de la configuración específica por posición","","| Fase | Modelo | Integral | R1 | R2 | R3 | R4 | R5 |","|---|---|---:|---:|---:|---:|---:|---:|",...output.selectedByPosition.flatMap(p=>[["V4",p.baseline],["Rolling-window posicional",p.positionSpecific]].map(([name,v]:any)=>"| "+p.phase+" | "+name+" | "+v.integralHits+"/"+v.n+" ("+pct(v.integralPct)+") | "+v.byPosition.map((x:any)=>x.hits+"/"+v.n+" ("+pct(x.pct)+")").join(" | ")+" |")),"","## Salvaguardas",...output.safeguards.map(x=>"- "+x)].join("\n");
await writeFile(dir+"/latest.md",lines+"\n");console.log(lines);
