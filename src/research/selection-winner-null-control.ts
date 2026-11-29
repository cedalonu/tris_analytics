/** Selection-winner null controls for context/pool exploration. */
export interface PoolDigitRow { target:number; candidatesByPool:Record<string,number[]>; }
export interface ContextSelectionNullGroup { context:string; discovery:PoolDigitRow[]; holdout:PoolDigitRow[]; }
export interface SelectionNullReport {
 method:string;replications:number;seed:number;observedDelta:number|null;nullMeanDelta:number|null;nullSdDelta:number|null;
 nullP025:number|null;nullMedian:number|null;nullP975:number|null;empiricalUpperTailP:number|null;
 randomChoiceMeanDelta:number|null;randomChoiceP025:number|null;randomChoiceMedian:number|null;randomChoiceP975:number|null;
 contexts:number;holdoutRows:number;fallbackContexts:number;minimumSupport:number;limitations:string[];
}
function rng(seed:number){let x=seed>>>0;return()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return(x>>>0)/4294967296;};}
function percentile(a:number[],p:number):number|null{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y),i=(s.length-1)*p,l=Math.floor(i),h=Math.ceil(i);return s[l]+(s[h]-s[l])*(i-l);}
function mean(a:number[]){return a.length?a.reduce((s,x)=>s+x,0)/a.length:null;}
export function simulateSelectionWinnerNull(groups:ContextSelectionNullGroup[],options:{replications?:number;seed?:number;minimumSupport?:number;baselinePool?:string}={}):SelectionNullReport{
 const reps=options.replications??999,seed=options.seed??20261129,min=options.minimumSupport??25,baseline=options.baselinePool??"frequency";
 if(!groups.length||!Number.isInteger(reps)||reps<100||!Number.isInteger(min)||min<1||!Number.isInteger(seed))throw new Error("invalid selection-null options");
 const methods=[...new Set(groups.flatMap(g=>[...g.discovery,...g.holdout].flatMap(r=>Object.keys(r.candidatesByPool))))].sort();
 if(!methods.includes(baseline))throw new Error("baseline pool missing from null-control data");
 const valid=(rows:PoolDigitRow[])=>rows.every(r=>Number.isInteger(r.target)&&r.target>=0&&r.target<=9&&methods.every(m=>Array.isArray(r.candidatesByPool[m])&&r.candidatesByPool[m].length>0&&r.candidatesByPool[m].every(d=>Number.isInteger(d)&&d>=0&&d<=9)));
 if(groups.some(g=>!g.context||!g.discovery.length||!g.holdout.length||!valid(g.discovery)||!valid(g.holdout)))throw new Error("invalid context null-control group");
 let observedHits=0,baseHits=0,nHold=0,fallbackContexts=0;
 const groupScores=groups.map(g=>{const counts=new Map(methods.map(m=>[m,{n:0,h:0}]));for(const row of g.discovery)for(const m of methods){const c=counts.get(m)!;c.n++;if(row.candidatesByPool[m].includes(row.target))c.h++;}
 const eligible=methods.filter(m=>counts.get(m)!.n>=min).sort((a,b)=>counts.get(b)!.h/counts.get(b)!.n-counts.get(a)!.h/counts.get(a)!.n||a.localeCompare(b));const choice=eligible[0]??baseline;if(!eligible.length)fallbackContexts++;
 const h=g.holdout.filter(r=>r.candidatesByPool[choice].includes(r.target)).length,b=g.holdout.filter(r=>r.candidatesByPool[baseline].includes(r.target)).length;
 observedHits+=h;baseHits+=b;nHold+=g.holdout.length;return {group:g,methods,baseline,choice};});
 const observedDelta=nHold?(observedHits-baseHits)/nHold:null,random=rng(seed),nullDeltas:number[]=[],randomChoiceDeltas:number[];
 randomChoiceDeltas=[];
 for(let k=0;k<reps;k++){let h=0,b=0,n=0,rh=0;
  for(const gs of groupScores){const g=gs.group,targets=g.discovery.map(x=>x.target);for(let i=targets.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[targets[i],targets[j]]=[targets[j],targets[i]];}
   const counts=new Map(methods.map(m=>[m,0]));for(let i=0;i<g.discovery.length;i++)for(const m of methods)if(g.discovery[i].candidatesByPool[m].includes(targets[i]))counts.set(m,counts.get(m)!+1);
   const eligible=methods.filter(m=>g.discovery.length>=min).sort((a,b)=>counts.get(b)!/g.discovery.length-counts.get(a)!/g.discovery.length||a.localeCompare(b));
   const selected=eligible[0]??baseline;
   for(const row of g.holdout){if(row.candidatesByPool[selected].includes(row.target))h++;if(row.candidatesByPool[baseline].includes(row.target))b++;const randMethod=methods[Math.floor(random()*methods.length)];if(row.candidatesByPool[randMethod].includes(row.target))rh++;n++;}
  }
  nullDeltas.push((h-b)/Math.max(1,n));randomChoiceDeltas.push((rh-b)/Math.max(1,n));
 }
 const mu=mean(nullDeltas)!,sd=Math.sqrt(nullDeltas.reduce((s,x)=>s+(x-mu)**2,0)/nullDeltas.length),exceed=nullDeltas.filter(x=>observedDelta!==null&&x>=observedDelta).length;
 return {method:"discovery-target-shuffle-winner-null-v1",replications:reps,seed,observedDelta,nullMeanDelta:mu,nullSdDelta:sd,nullP025:percentile(nullDeltas,.025),nullMedian:percentile(nullDeltas,.5),nullP975:percentile(nullDeltas,.975),empiricalUpperTailP:observedDelta===null?null:(exceed+1)/(reps+1),randomChoiceMeanDelta:mean(randomChoiceDeltas),randomChoiceP025:percentile(randomChoiceDeltas,.025),randomChoiceMedian:percentile(randomChoiceDeltas,.5),randomChoiceP975:percentile(randomChoiceDeltas,.975),contexts:groups.length,holdoutRows:nHold,fallbackContexts,minimumSupport:min,limitations:["Discovery targets are shuffled within context to break target-method alignment while retaining context-specific target frequencies and method candidate sets.","The null selector chooses the best of the tested methods after shuffled discovery, then evaluates on untouched holdout outcomes; the comparison is an empirical diagnostic, not a calibrated causal or prize-probability claim.","Random-method control samples a method independently for each holdout row; this is a broad random-choice benchmark and not identical to the discovery-trained selector.","The control inherits the fixed candidate methods and context definitions; it does not adjust every research hypothesis ever explored outside this experiment.","No production pools, rankings, weights, forecasts, or prospective records are modified."]};
}
