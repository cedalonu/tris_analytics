import type { Digit } from "../research-core";

export interface R5GaltonInputs {
  transition: Digit[];
  complementary: Digit[];
  history: Digit[];
  recentWindow?: number;
  previousWindow?: number;
  layers?: number;
  rankDisagreementWeight?: number;
  thresholdStart?: number;
  thresholdEnd?: number;
  priority?: "alternate" | "left-first" | "right-first";
  neighborCoupling?: number;
  forceDamping?: number;
  trajectoryMemory?: number;
  velocityRetention?: number;
}
export interface R5GaltonTrace {
  base: Digit[];
  final: Digit[];
  forceByDigit: number[];
  layers: Digit[][];
  moves: number;
  recentWindow: number;
  previousWindow: number;
  layerCount: number;
}
const DIGITS: Digit[]=[0,1,2,3,4,5,6,7,8,9];
const rankMap=(ranking:Digit[])=>Array.from({length:10},(_,d)=>ranking.indexOf(d as Digit)<0?9:ranking.indexOf(d as Digit));
function rate(history:Digit[],digit:Digit){return history.length?history.filter(x=>x===digit).length/history.length:0;}
/** Deterministic Galton-inspired ranking cascade; identical inputs always produce identical output. No RNG: each peg's direction comes
 * from rank disagreement (Transition vs Complementary) and recent positional momentum.
 * Adjacent swaps preserve a permutation and each digit can move at most one lane/layer.
 */
export function buildR5GaltonRanking(input:R5GaltonInputs):R5GaltonTrace{
 const recentWindow=Math.max(1,Math.floor(input.recentWindow??12));
 const previousWindow=Math.max(1,Math.floor(input.previousWindow??12));
 const layerCount=Math.max(1,Math.floor(input.layers??9));
 const rankWeight=Math.max(0,Math.min(1,input.rankDisagreementWeight??0.68));
 const momentumWeight=1-rankWeight;
 const thresholdStart=Math.max(0,input.thresholdStart??0.34);
 const thresholdEnd=Math.max(0,input.thresholdEnd??0);
 const priority=input.priority??"alternate";
 const transition=input.transition.length===10?input.transition:DIGITS;
 const complementary=input.complementary.length===10?input.complementary:DIGITS;
 const tRank=rankMap(transition),cRank=rankMap(complementary);
 const recent=input.history.slice(-recentWindow),previous=input.history.slice(-(recentWindow+previousWindow),-recentWindow);
 const rawForce=DIGITS.map(d=>{
   const disagreement=(cRank[d]-tRank[d])/9;
   const momentum=rate(recent,d)-rate(previous,d);
   return rankWeight*disagreement+momentumWeight*momentum;
 });
 const neighborCoupling=Math.max(0,Math.min(1,input.neighborCoupling??0));
 const forceDamping=Math.max(0,Math.min(1,input.forceDamping??1));
 const trajectoryMemory=Math.max(0,Math.min(1,input.trajectoryMemory??0));
 const velocityRetention=Math.max(0,Math.min(1,input.velocityRetention??0.5));
 const base=[...transition].sort((a,b)=>(tRank[a]+cRank[a])- (tRank[b]+cRank[b])||a-b);
 const forceByDigit=rawForce.map((force,d)=>{
   const index=base.indexOf(d as Digit),left=index>0?rawForce[base[index-1]]:force,right=index<9?rawForce[base[index+1]]:force;
   const neighborMean=(left+right)/2;
   return forceDamping*((1-neighborCoupling)*force+neighborCoupling*neighborMean);
 });
 let order=[...base],moves=0;const trace:Digit[][]=[ [...order] ];
 const velocity=Array(10).fill(0) as number[];
 const thresholds=Array.from({length:layerCount},(_,i)=>thresholdStart+(thresholdEnd-thresholdStart)*(i/Math.max(1,layerCount-1)));
 for(let layer=0;layer<layerCount;layer++){
  const before=[...order];
  const layerForce=forceByDigit.map((force,d)=>force+trajectoryMemory*velocity[d]);
  const moved=new Set<Digit>(),leftFirst=priority==="left-first"||(priority==="alternate"&&layer%2===0),threshold=thresholds[layer];
  const moveLeft=()=>{for(let i=1;i<10;i++){const d=order[i],neighbor=order[i-1];if(moved.has(d)||moved.has(neighbor))continue;if(layerForce[d]>threshold&&layerForce[d]>layerForce[neighbor]){order[i-1]=d;order[i]=neighbor;moved.add(d);moved.add(neighbor);moves++;}}};
  const moveRight=()=>{for(let i=0;i<9;i++){const d=order[i],neighbor=order[i+1];if(moved.has(d)||moved.has(neighbor))continue;if(layerForce[d]<-threshold&&layerForce[d]<layerForce[neighbor]){order[i+1]=d;order[i]=neighbor;moved.add(d);moved.add(neighbor);moves++;}}};
  if(leftFirst){moveLeft();moveRight();}else{moveRight();moveLeft();}
  for(const digit of DIGITS){const displacement=before.indexOf(digit)-order.indexOf(digit);velocity[digit]=velocityRetention*velocity[digit]+(1-velocityRetention)*Math.sign(displacement);}
  trace.push([...order]);
 }
 return {base,final:order,forceByDigit,layers:trace,moves,recentWindow,previousWindow,layerCount};
}
