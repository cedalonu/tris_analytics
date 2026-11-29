/** Walk-forward pool method comparison against uniform and frequency baselines.
 * Descriptive research only; callers must supply validated, chronologically sorted draws.
 */
import { RESEARCH_POOL_METHODS, buildResearchPools, type Draw, type Digit, type Pos, type ResearchPoolMethod } from '../research-core';


export interface PoolExperimentRow {
  position:Pos; method:ResearchPoolMethod; poolSize:number; window:number; tested:number;
  hits:number; hitRate:number; uniformRate:number; liftVsUniform:number;
  fixedFrequencyHits:number; fixedFrequencyRate:number;
  rollingFrequencyHits:number; rollingFrequencyRate:number;
  pairedDiffVsRolling:number; pairedDiffCI95:[number,number];
  warnings:string[];
}
const METHODS:ResearchPoolMethod[]=RESEARCH_POOL_METHODS;
const DIGITS:Digit[]=[0,1,2,3,4,5,6,7,8,9];
const topFrequency=(history:Digit[],size:number):Digit[]=>{
 const counts=Array(10).fill(0);
 for(const d of history)counts[d]++;
 return DIGITS.slice().sort((a,b)=>counts[b]-counts[a]||a-b).slice(0,size);
};
/** Approximate paired confidence interval for mean per-draw hit difference. */
const pairedCI=(values:number[]):[number,number]=>
{
 if(!values.length)return [0,0];
 const mean=values.reduce((s,x)=>s+x,0)/values.length;
 if(values.length<2)return [mean,mean];
 const variance=values.reduce((s,x)=>s+(x-mean)**2,0)/(values.length-1);
 const se=Math.sqrt(variance/values.length);
 return [mean-1.96*se,mean+1.96*se];
};
const validateInputs=(draws:Draw[],position:Pos,methods:ResearchPoolMethod[],sizes:number[],minTrain:number,window:number)=>{
 if(!Number.isInteger(position)||position<0||position>4)throw new Error('position must be an integer from 0 to 4');
 if(!Number.isInteger(minTrain)||minTrain<1)throw new Error('minTrain must be a positive integer');
 if(!Number.isInteger(window)||window<1)throw new Error('window must be a positive integer');
 if(!methods.length||methods.some(m=>!METHODS.includes(m)))throw new Error('methods must contain valid pool methods');
 if(!sizes.length||sizes.some(s=>!Number.isInteger(s)||s<1||s>10))throw new Error('sizes must be integers from 1 to 10');
 for(let i=0;i<draws.length;i++){
  const d=draws[i];
  if(!Number.isInteger(d.drawId)||d.drawId<=0||!Array.isArray(d.digits)||d.digits.length!==5||d.digits.some(x=>!Number.isInteger(x)||x<0||x>9))
   throw new Error('draws must be validated with five digits 0-9 and positive integer IDs');
  if(i&&draws[i].drawId<=draws[i-1].drawId)throw new Error('draws must be strictly sorted by ascending drawId');
 }
};
/** Walk-forward: all pools for target draw use prior observations only. */
export function runPoolMethodExperiment(draws:Draw[],position:Pos,methods:ResearchPoolMethod[],sizes:number[],minTrain=100,window=50):PoolExperimentRow[]{
 validateInputs(draws,position,methods,sizes,minTrain,window);
 const out:PoolExperimentRow[]=[];
 const fixedHistory=draws.slice(0,minTrain).map(d=>d.digits[position]);
 const uniqueSizes=[...new Set(sizes)].sort((a,b)=>a-b);
 // Cache all pool rankings at size 10 once per target; smaller pools are prefixes.
 const fixedRank=topFrequency(fixedHistory,10);
 const accum=new Map<string,{hits:number;fixed:number;rolling:number;deltas:number[];tested:number}>();
 for(const method of methods)for(const k of uniqueSizes)accum.set(`${method}:${k}`,{hits:0,fixed:0,rolling:0,deltas:[],tested:0});
 const globalCounts=Array(10).fill(0),rollingCounts=Array(10).fill(0),lastSeen=Array(10).fill(-1);
 const historyDigits=draws.map(d=>d.digits[position]);
 for(let i=0;i<draws.length;i++){
  if(i>0){const added=historyDigits[i-1];globalCounts[added]++;lastSeen[added]=i-1;
   if(i-1>=window){const removed=historyDigits[i-1-window];rollingCounts[removed]--;}
   rollingCounts[added]++;}
  if(i<minTrain)continue;
  const target=historyDigits[i],recentLength=Math.min(i,window);
  const ranking=(method:ResearchPoolMethod):Digit[]=>DIGITS.slice().sort((a,b)=>{
   const absenceA=lastSeen[a]<i-window?recentLength:Math.max(0,i-1-lastSeen[a]);
   const absenceB=lastSeen[b]<i-window?recentLength:Math.max(0,i-1-lastSeen[b]);
   const recentRateA=rollingCounts[a]/Math.max(1,recentLength),recentRateB=rollingCounts[b]/Math.max(1,recentLength);
   let scoreA=0,scoreB=0;
   switch(method){
    case 'frequency':scoreA=globalCounts[a];scoreB=globalCounts[b];break;
    case 'long-absence':scoreA=absenceA;scoreB=absenceB;break;
    case 'short-absence':scoreA=-absenceA;scoreB=-absenceB;break;
    case 'recent-frequency':scoreA=rollingCounts[a];scoreB=rollingCounts[b];break;
    case 'balanced':scoreA=recentRateA+absenceA/Math.max(1,i);scoreB=recentRateB+absenceB/Math.max(1,i);break;
    case 'balanced-80-20':scoreA=.8*recentRateA+.2*absenceA/Math.max(1,recentLength);scoreB=.8*recentRateB+.2*absenceB/Math.max(1,recentLength);break;
    case 'balanced-70-30':scoreA=.7*recentRateA+.3*absenceA/Math.max(1,recentLength);scoreB=.7*recentRateB+.3*absenceB/Math.max(1,recentLength);break;
   }
   return scoreA===scoreB?a-b:scoreB-scoreA;
  });
  const ranks=new Map<ResearchPoolMethod,Digit[]>();for(const m of methods)ranks.set(m,ranking(m));
  const rollingRank=ranking('recent-frequency');
  for(const method of methods)for(const k of uniqueSizes){
   const pool=ranks.get(method)!.slice(0,k),fixedPool=fixedRank.slice(0,k),rollingPool=rollingRank.slice(0,k);
   const a=accum.get(`${method}:${k}`)!;const h=pool.includes(target)?1:0,fh=fixedPool.includes(target)?1:0,rh=rollingPool.includes(target)?1:0;
   a.hits+=h;a.fixed+=fh;a.rolling+=rh;a.deltas.push(h-rh);a.tested++;
  }
 }
 for(const method of methods)for(const k of uniqueSizes){
  const a=accum.get(`${method}:${k}`)!,tested=a.tested,rate=tested?a.hits/tested:0,fr=tested?a.fixed/tested:0,rr=tested?a.rolling/tested:0;
  out.push({position,method,poolSize:k,window,tested,hits:a.hits,hitRate:rate,uniformRate:k/10,liftVsUniform:rate/(k/10),
   fixedFrequencyHits:a.fixed,fixedFrequencyRate:fr,rollingFrequencyHits:a.rolling,rollingFrequencyRate:rr,
   pairedDiffVsRolling:tested?a.deltas.reduce((s,x)=>s+x,0)/tested:0,pairedDiffCI95:pairedCI(a.deltas),
   warnings:['Walk-forward pools use only preceding draws; baseline pools use the same prior history for each evaluated draw.',
    'Pools 1–3 use incremental counts and last-seen state; Pools 4–7 use the canonical two-window structural, momentum and cycle engine. Sizes are prefixes of a full ranking.',
    'Paired CI is a simple normal approximation and does not account for serial dependence or multiple comparisons.',
    'Candidate method/size/window selection creates optimism; treat this as discovery, then freeze candidates for new validation data.']});
 }
 return out;
}
/** Full exploratory matrix across positions, methods, pool sizes and trailing windows. */
export function runPoolExperimentMatrix(draws:Draw[],positions:Pos[]=[0,1,2,3,4],methods:ResearchPoolMethod[]=METHODS,sizes:number[]=[1,2,3,4,5,6,7,8,9,10],minTrain=100,windows:number[]=[20,50,100,200]):PoolExperimentRow[]{
 if(!windows.length||windows.some(w=>!Number.isInteger(w)||w<1))throw new Error('windows must be positive integers');
 const rows:PoolExperimentRow[]=[];
 for(const position of positions)for(const window of [...new Set(windows)])
  rows.push(...runPoolMethodExperiment(draws,position,methods,sizes,minTrain,window));
 return rows;
}
