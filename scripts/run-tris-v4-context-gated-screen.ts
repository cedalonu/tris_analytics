import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { importTrisCsv } from "../src/research/data-adapter";
import { buildV4Report } from "../src/HybridV4Panel";

const file=process.argv[2]??"data/canonical/Tris.csv";
const raw=await readFile(file,"utf8"), parsed=importTrisCsv(raw);
if(parsed.validation.errors.length) throw Error(parsed.validation.errors.slice(0,20).join("\n"));
if(parsed.validation.warnings.some(x=>x.startsWith("draw gap "))) throw Error("CSV has draw gaps; evaluation stopped.");
const draws=parsed.validation.valid, report=buildV4Report(draws as any,3,5,300) as any;
if(!report) throw Error("V4 report unavailable");
const rows=report.backtest as any[], byId=new Map(draws.map((d:any,i:number)=>[d.drawId,i]));
const smooth=(h:number,n:number)=>(h+1)/(n+10);
type Mode="V4"|"SAME"|"CROSS"|"BLEND";
const modes:Mode[]=["V4","SAME","CROSS","BLEND"];
function score(idx:number,pos:number,digit:number,kind:Exclude<Mode,"V4">){
 const start=Math.max(1,idx-150), prev=draws[idx-1].digits;
 const sources=kind==="SAME"?[pos]:kind==="CROSS"?[pos-1,pos+1].filter(x=>x>=0&&x<5):[pos,...[pos-1,pos+1].filter(x=>x>=0&&x<5)];
 const vals:number[]=[];
 for(const src of sources){let n=0,h=0;for(let j=start;j<idx;j++){if(draws[j-1].digits[src]===prev[src]){n++;if(draws[j].digits[pos]===digit)h++;}}vals.push(smooth(h,n));}
 return vals.length?vals.reduce((a,b)=>a+Math.log(b),0)/vals.length:Math.log(.1);
}
function features(idx:number){
 const p=draws[idx-1].digits, pp=draws[idx-2]?.digits??p;
 const unique=new Set(p).size, odd=p.filter((x:number)=>x%2===1).length, sum=p.reduce((a:number,b:number)=>a+b,0);
 const adjacent=p.slice(0,4).filter((x:number,i:number)=>Math.abs(x-p[i+1])===1).length;
 const repeated=p.filter((x:number,i:number)=>x===pp[i]).length;
 return {
  unique:unique<=2?"1-2":String(unique),
  parity:odd<=1?"0-1":odd>=4?"4-5":"2-3",
  sum:sum<15?"0-14":sum<30?"15-29":"30-45",
  adjacent:adjacent===0?"0":adjacent===1?"1":"2+",
  repeated:repeated===0?"0":repeated===1?"1":"2+"
 };
}
const candidates=rows.map((row:any)=>{
 const idx=byId.get(row.drawId);if(idx===undefined)throw Error("Missing draw "+row.drawId);
 const actual=row.actual as number[], ranking=row.rankings as number[][];
 const picks:Record<Mode,number[][]>={V4:[],SAME:[],CROSS:[],BLEND:[]};
 for(let p=0;p<5;p++){
  const base=ranking[p];
  picks.V4[p]=base.slice(0,5);
  for(const mode of ["SAME","CROSS","BLEND"] as const)
   picks[mode][p]=base.map((digit:number,rank:number)=>({digit,rank,s:score(idx,p,digit,mode)})).sort((a,b)=>b.s-a.s||a.rank-b.rank).slice(0,5).map(x=>x.digit);
 }
 return {drawId:row.drawId,actual,picks,features:features(idx)};
});
const n=candidates.length,a=Math.floor(n*.5),b=Math.floor(n*.75);
const splits=[{id:"Discovery",s:0,e:a},{id:"Validation",s:a,e:b},{id:"Holdout",s:b,e:n}];
const featureNames=["unique","parity","sum","adjacent","repeated"] as const;
const minSupport=20;
function hits(mode:Mode,pos:number,subset:typeof candidates){return subset.filter(x=>x.picks[mode][pos].includes(x.actual[pos])).length;}
function learn(feature:typeof featureNames[number]){
 const rules:any[]=[];
 for(let p=0;p<5;p++){
  const keys=[...new Set(candidates.slice(0,a).map(x=>x.features[feature]))].sort();
  for(const key of keys){
   const subset=candidates.slice(0,a).filter(x=>x.features[feature]===key),base=hits("V4",p,subset);
   let selected:Mode="V4",best=base/Math.max(1,subset.length);
   for(const mode of modes.slice(1)){const rate=hits(mode,p,subset)/Math.max(1,subset.length);if(rate>best+1e-12){best=rate;selected=mode;}}
   if(subset.length<minSupport||best<=base/Math.max(1,subset.length))selected="V4";
   rules.push({feature,position:p+1,context:key,discoveryN:subset.length,selected,discoveryRate:best,baselineRate:base/Math.max(1,subset.length)});
  }
 }
 return rules;
}
function evaluate(subset:typeof candidates,rules:any[],feature:typeof featureNames[number]){
 const byRule=new Map(rules.map(r=>[r.position+"|"+r.context,r.selected]));
 let integral=0;const posHits=[0,0,0,0,0],dist=Array(6).fill(0);
 for(const row of subset){let count=0;for(let p=0;p<5;p++){const mode=(byRule.get((p+1)+"|"+row.features[feature])??"V4") as Mode;if(row.picks[mode][p].includes(row.actual[p])){count++;posHits[p]++;}}dist[count]++;if(count===5)integral++;}
 return {n:subset.length,integralHits:integral,integralPct:100*integral/subset.length,byPosition:posHits.map((h,p)=>({position:"R"+(p+1),hits:h,pct:100*h/subset.length})),distribution:dist};
}
const results=featureNames.map(feature=>{const rules=learn(feature);return {feature,rules,phases:splits.map(s=>({phase:s.id,firstDraw:candidates[s.s]?.drawId,lastDraw:candidates[s.e-1]?.drawId,baseline:evaluate(candidates.slice(s.s,s.e),[],feature),gated:evaluate(candidates.slice(s.s,s.e),rules,feature)}))};});
const output={experiment:"V4 context-gated positional reranking screen",source:file,sha256:createHash("sha256").update(raw).digest("hex"),datasetDraws:draws.length,evaluationDraws:n,firstDraw:candidates[0]?.drawId,lastDraw:candidates.at(-1)?.drawId,candidatesPerPosition:5,rankingDepth:10,transitionWindow:150,minDiscoverySupport:minSupport,features:{unique:"unique digits in previous draw: 1-2,3,4,5",parity:"odd digits in previous draw: 0-1,2-3,4-5",sum:"previous draw digit sum: 0-14,15-29,30-45",adjacent:"adjacent positional pairs differing by exactly one: 0,1,2+",repeated:"same-position repeats vs draw before previous: 0,1,2+"},split:splits.map(s=>({id:s.id,n:s.e-s.s,firstDraw:candidates[s.s]?.drawId,lastDraw:candidates[s.e-1]?.drawId})),results,safeguards:["V4 engines and top-ten rankings remain frozen; each alternative only reorders those ten candidates.","All methods retain exactly five candidates per position.","Transition estimates for each target use only draws strictly earlier than the target, in a rolling 150-draw window with Laplace smoothing.","Context is computed only from the immediately previous draw (and one prior draw for same-position repeats).","Context-to-method rules are learned only on Discovery and frozen for Validation and Holdout.","Minimum Discovery support is 20; ties and non-improvements fall back to V4.","This is an exploratory screen; no predictive or causal claim is made."]};
const dir="reports/v4-context-gated-screen";await mkdir(dir,{recursive:true});await writeFile(dir+"/latest.json",JSON.stringify(output,null,2)+"\n");
const md=["# V4 · criba de reordenamiento condicionado por estructura del sorteo previo","","- Histórico válido: "+draws.length,"- Ventana evaluada: "+n+" (#"+output.firstDraw+"–#"+output.lastDraw+")","- SHA-256: "+output.sha256,"- Cinco candidatos por posición; ranking base Top 10 V4.","- Las reglas se aprenden solo en Discovery y quedan congeladas.",...results.flatMap(r=>["","## Contexto: "+r.feature,"","| Fase | Método | Integral | R1 | R2 | R3 | R4 | R5 |","|---|---|---:|---:|---:|---:|---:|---:|",...r.phases.flatMap((p:any)=>[["V4",p.baseline],["Selector contextual",p.gated]].map(([name,v]:any)=>"| "+p.phase+" | "+name+" | "+v.integralHits+"/"+v.n+" ("+v.integralPct.toFixed(2)+"%) | "+v.byPosition.map((x:any)=>x.hits+"/"+v.n+" ("+x.pct.toFixed(1)+"%)").join(" | ")+" |")),"","Reglas aprendidas en Discovery: "+r.rules.filter((x:any)=>x.selected!=="V4").length+" / "+r.rules.length+" contextos-position seleccionan una variante distinta de V4."]), "","## Salvaguardas",...output.safeguards.map(x=>"- "+x)].join("\n");
await writeFile(dir+"/latest.md",md+"\n");console.log(JSON.stringify(output,null,2));
