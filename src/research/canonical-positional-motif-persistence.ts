import type { Draw } from "../research-core";
import { enumerateStructuralMotifs, type MotifWindow, type TriadType } from "./structural-motifs";
import { analyzeMotifPersistence } from "./structural-motif-persistence";

export type PositionalMotifPersistenceReport = {
  method:"canonical-positional-motif-persistence-v1";
  parameters:{windowDraws:number;stepDraws:number;permutations:number;seed:number;fdr:number;minimumMutualInformationBits:number};
  source:{drawCount:number;firstDrawId:number;lastDrawId:number;firstDate:string|null;lastDate:string|null};
  windows:MotifWindow[];
  windowEdges:Array<Array<{left:string;right:string;mutualInformationBits:number;pValue:number;qValue:number}>>;
  persistence:ReturnType<typeof analyzeMotifPersistence>;
  summary:{windows:number;significantEdges:number;trackedTriads:number;changeEpisodes:number;persistentEpisodes:number;stableRuns:number;};
  limitations:string[];
};
const positions=["R1","R2","R3","R4","R5"];
function mutualInformation(a:number[],b:number[]):number{
 const n=a.length;if(!n)return 0;const joint=Array.from({length:10},()=>Array(10).fill(0)),ca=Array(10).fill(0),cb=Array(10).fill(0);
 for(let i=0;i<n;i++){joint[a[i]][b[i]]++;ca[a[i]]++;cb[b[i]]++;}
 let result=0;for(let x=0;x<10;x++)for(let y=0;y<10;y++){const c=joint[x][y];if(c)result+=(c/n)*Math.log2((c*n)/(ca[x]*cb[y]));}return Math.max(0,result);
}
function rng(seed:number){let state=seed>>>0||1;return()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return(state>>>0)/4294967296;};}
function shuffle<T>(arr:T[],random:()=>number){const out=[...arr];for(let i=out.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out;}
function bh(values:number[]){const ordered=values.map((p,i)=>({p,i})).sort((a,b)=>a.p-b.p),q=Array(values.length).fill(1);let min=1;for(let k=ordered.length-1;k>=0;k--){min=Math.min(min,ordered[k].p*ordered.length/(k+1));q[ordered[k].i]=min;}return q;}
function windowsOf(draws:Draw[],size:number,step:number){const out:Array<{start:number;end:number;rows:Draw[]}>=[];
 for(let end=size;end<=draws.length;end+=step)out.push({start:end-size,end,rows:draws.slice(end-size,end)});
 if(draws.length>=size&&(!out.length||out.at(-1)!.end!==draws.length))out.push({start:draws.length-size,end:draws.length,rows:draws.slice(-size)});
 return out;}
export function analyzeCanonicalPositionalMotifPersistence(draws:Draw[],o:{windowDraws?:number;stepDraws?:number;permutations?:number;seed?:number;fdr?:number;minimumMutualInformationBits?:number}={}):PositionalMotifPersistenceReport{
 const windowDraws=Math.max(100,Math.floor(o.windowDraws??200)),stepDraws=Math.max(25,Math.floor(o.stepDraws??100)),permutations=Math.max(99,Math.min(1999,Math.floor(o.permutations??199))),seed=o.seed??850528,fdr=o.fdr??0.05,minimumMutualInformationBits=Math.max(0,o.minimumMutualInformationBits??0.01);
 if(draws.length<windowDraws)throw new Error("Se requieren al menos "+windowDraws+" sorteos validados para ventanas estructurales.");
 for(let i=0;i<draws.length;i++){const d=draws[i];if(!Number.isInteger(d.drawId)||d.digits.length!==5||d.digits.some(x=>!Number.isInteger(x)||x<0||x>9))throw new Error("Histórico inválido en el concurso "+d.drawId);if(i&&d.drawId!==draws[i-1].drawId+1)throw new Error("Hay salto de concursos; se bloquea análisis estructural.");}
 const chunks=windowsOf(draws,windowDraws,stepDraws),allWindows:MotifWindow[]=[],windowEdges:PositionalMotifPersistenceReport["windowEdges"]=[];
 chunks.forEach((chunk,wIndex)=>{const cols=positions.map((_,p)=>chunk.rows.map(d=>d.digits[p])),pairStats:Array<{left:string;right:string;mi:number;p:number}>=[];
 for(let a=0;a<5;a++)for(let b=a+1;b<5;b++){const observed=mutualInformation(cols[a],cols[b]),random=rng(seed+wIndex*1009+a*53+b*17),nullValues:number[]=[];
 for(let r=0;r<permutations;r++)nullValues.push(mutualInformation(cols[a],shuffle(cols[b],random)));
 const p=(nullValues.filter(x=>x>=observed-1e-12).length+1)/(permutations+1);pairStats.push({left:positions[a],right:positions[b],mi:observed,p});}
 const qs=bh(pairStats.map(x=>x.p)),edges=pairStats.map((x,i)=>({...x,q:qs[i]}));windowEdges.push(edges.map(x=>({left:x.left,right:x.right,mutualInformationBits:x.mi,pValue:x.p,qValue:x.q})));
 const supported=edges.filter(x=>x.q<=fdr&&x.mi>=minimumMutualInformationBits).map(x=>({left:x.left,right:x.right,strength:x.mi,status:"supported" as const,observations:chunk.rows.length,adjustedPValue:x.q,persistent:false}));
 const motifs=enumerateStructuralMotifs(positions,supported),counts:Record<TriadType,number>={empty:0,"single-edge":0,wedge:0,triangle:0};motifs.forEach(m=>counts[m.type]++);
 const total=motifs.length||1,rates=Object.fromEntries(Object.keys(counts).map(k=>[k,counts[k as TriadType]/total])) as Record<TriadType,number>;
 allWindows.push({index:wIndex,startDate:chunk.rows[0].date??String(chunk.rows[0].drawId),endDate:chunk.rows.at(-1)!.date??String(chunk.rows.at(-1)!.drawId),packageCount:chunk.rows.length,nodes:5,edges:supported.length,motifs,counts,rates});
 });
 const persistence=analyzeMotifPersistence(allWindows,2),significantEdges=windowEdges.reduce((n,edges)=>n+edges.filter(e=>e.qValue<=fdr&&e.mutualInformationBits>=minimumMutualInformationBits).length,0);
 return{method:"canonical-positional-motif-persistence-v1",parameters:{windowDraws,stepDraws,permutations,seed,fdr,minimumMutualInformationBits},source:{drawCount:draws.length,firstDrawId:draws[0].drawId,lastDrawId:draws.at(-1)!.drawId,firstDate:draws[0].date??null,lastDate:draws.at(-1)!.date??null},windows:allWindows,windowEdges,persistence,summary:{windows:allWindows.length,significantEdges,trackedTriads:persistence.summary.trackedTriads,changeEpisodes:persistence.summary.changeEpisodes,persistentEpisodes:persistence.summary.persistentEpisodes,stableRuns:persistence.summary.stableRuns},limitations:["Descriptive exploratory graph of positional dependencies derived from the canonical draws; it is a distinct construction from the hypothesis-network motif analysis of research packages.","Pairwise mutual information is screened with within-window permutation and Benjamini–Hochberg adjustment across the 10 position pairs. This does not calibrate selection across overlapping time windows or triads.","Rolling windows overlap; persistence counts consecutive overlapping windows and is not independent replication.","No prospective holdout, block-bootstrap calibration, or null simulation of the entire motif/persistence pipeline is performed.","Structural dependence does not establish predictive value for future draws."]};
}
