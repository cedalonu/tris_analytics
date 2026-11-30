import { buildResearchPool, RESEARCH_POOL_METHODS, type Digit, type Draw, type Pos, type ResearchPoolMethod } from "../research-core";
import { calculateLegacyPools } from "./legacy-pool-engine";

export const INTEGRATED_POOL_IDS = [
  "frequency", "long-absence", "short-absence", "balanced", "recent-frequency", "balanced-80-20", "balanced-70-30",
  "final", "p2", "p3", "p4", "p5", "p6", "p7",
] as const;
export type IntegratedPoolId = typeof INTEGRATED_POOL_IDS[number];
export type SignalWeights = {
  poolSupport: number;
  contourLevel: number;
  contourMovement: number;
  equilibriumStability: number;
  equilibriumConvergence: number;
};
export const DEFAULT_SIGNAL_WEIGHTS: SignalWeights = {
  poolSupport: 0.35,
  contourLevel: 0.20,
  contourMovement: 0.10,
  equilibriumStability: 0.20,
  equilibriumConvergence: 0.15,
};
export type SignalBreakdown = {
  digit: Digit;
  poolVotes: number;
  poolSupport: number;
  contourLevel: number | null;
  contourMovement: number | null;
  contourDirection: number | null;
  equilibriumBias: number;
  equilibriumStability: number;
  equilibriumConvergence: number;
  compositeScore: number;
};
export type IntegratedPosition = {
  position: Pos;
  poolSize: number;
  historyCount: number;
  pools: Record<IntegratedPoolId, Digit[]>;
  ranking: SignalBreakdown[];
  windows: number[];
  contourWindow: number;
  warnings: string[];
};

const DIGITS: Digit[] = [0,1,2,3,4,5,6,7,8,9];
const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const mean = (values: number[]) => values.length ? values.reduce((a,b)=>a+b,0)/values.length : 0;
const percentileRanks = (values: number[]) => {
  const sorted = [...values].sort((a,b)=>a-b);
  return values.map(value => sorted.length <= 1 ? 0.5 : sorted.filter(v=>v<value).length/(sorted.length-1));
};
const legacyIds = ["final","p2","p3","p4","p5","p6","p7"] as const;

/**
 * Builds the existing 14 pool outputs and adds a non-destructive Contour-Z /
 * equilibrium ranking layer. All inputs are strictly prior-history observations.
 */
export function buildIntegratedPosition(
  history: Digit[],
  position: Pos,
  poolSize: number,
  options: { contourWindow?: number; equilibriumWindows?: number[]; weights?: Partial<SignalWeights>; globalCounts?: number[]; historyCount?: number } = {},
): IntegratedPosition {
  const historyCount = options.historyCount ?? history.length;
  const k = Math.max(1, Math.min(10, Math.floor(poolSize)));
  const contourWindow = Math.max(2, Math.floor(options.contourWindow ?? 20));
  const windows = [...new Set((options.equilibriumWindows ?? [20,50,100,200]).map(w=>Math.max(2,Math.floor(w))))].sort((a,b)=>a-b);
  const weights = { ...DEFAULT_SIGNAL_WEIGHTS, ...options.weights };
  const methods = RESEARCH_POOL_METHODS as ResearchPoolMethod[];
  const researchPools = Object.fromEntries(methods.map(method => [
    method,
    buildResearchPool(history, method, k, Math.max(50, windows[windows.length-1] ?? 200), options.globalCounts),
  ])) as Record<ResearchPoolMethod, Digit[]>;
  const legacy = calculateLegacyPools(history.map(digit => ({win:[digit]})), k);
  const pools = {
    ...researchPools,
    final: legacy.final as Digit[], p2: legacy.p2 as Digit[], p3: legacy.p3 as Digit[],
    p4: legacy.p4 as Digit[], p5: legacy.p5 as Digit[], p6: legacy.p6 as Digit[], p7: legacy.p7 as Digit[],
  } as Record<IntegratedPoolId, Digit[]>;

  const recent = history.slice(-contourWindow);
  const previous = history.slice(-2*contourWindow, -contourWindow);
  const currentCounts = DIGITS.map(d => recent.filter(x=>x===d).length);
  const previousCounts = DIGITS.map(d => previous.filter(x=>x===d).length);
  const poolVotes = DIGITS.map(d => INTEGRATED_POOL_IDS.filter(id=>pools[id].includes(d)).length);

  const contourLevel: (number|null)[] = DIGITS.map(digit => {
    const ratios = INTEGRATED_POOL_IDS.flatMap(id => {
      const pool = pools[id];
      if (!pool.includes(digit) || !pool.length) return [];
      const maxZ = Math.max(1, ...pool.map(n=>currentCounts[n]));
      return [currentCounts[digit]/maxZ];
    });
    return ratios.length ? mean(ratios) : null;
  });
  const contourMovement: (number|null)[] = DIGITS.map(digit => {
    const movements = INTEGRATED_POOL_IDS.flatMap(id => {
      const pool = pools[id];
      if (!pool.includes(digit) || !pool.length || previous.length < 2) return [];
      const maxCurrent = Math.max(1,...pool.map(n=>currentCounts[n]));
      const maxPrevious = Math.max(1,...pool.map(n=>previousCounts[n]));
      const currentRatio = currentCounts[digit]/maxCurrent;
      const previousRatio = previousCounts[digit]/maxPrevious;
      return [Math.abs(currentRatio-previousRatio)];
    });
    return movements.length ? mean(movements) : null;
  });
  const contourDirection: (number|null)[] = DIGITS.map(digit => {
    const movements = INTEGRATED_POOL_IDS.flatMap(id => {
      const pool = pools[id];
      if (!pool.includes(digit) || !pool.length || previous.length < 2) return [];
      const maxCurrent = Math.max(1,...pool.map(n=>currentCounts[n]));
      const maxPrevious = Math.max(1,...pool.map(n=>previousCounts[n]));
      return [currentCounts[digit]/maxCurrent-previousCounts[digit]/maxPrevious];
    });
    return movements.length ? mean(movements) : null;
  });

  const fullRate = historyCount ? 0.1 : 0.1;
  const empiricalRates = DIGITS.map(d => historyCount ? (options.globalCounts?.[d] ?? history.filter(x=>x===d).length)/historyCount : fullRate);
  const deviationFor = (sample: Digit[], digit: Digit, p: number) => {
    if (sample.length < 2) return null;
    const observed = sample.filter(x=>x===digit).length;
    const expected = sample.length*p;
    const variance = sample.length*p*(1-p);
    return variance > 0 ? (observed-expected)/Math.sqrt(variance) : 0;
  };
  const currentDeviations = DIGITS.map(digit => windows.map(window =>
    deviationFor(history.slice(-window),digit,empiricalRates[digit]),
  ));
  const priorDeviations = DIGITS.map(digit => windows.map(window =>
    deviationFor(history.slice(-2*window,-window),digit,empiricalRates[digit]),
  ));
  const equilibriumBias = DIGITS.map((_,digit) => {
    const deviations = currentDeviations[digit].filter((v):v is number=>v!==null);
    return mean(deviations);
  });
  const equilibriumStability = DIGITS.map((_,digit) => {
    const deviations = currentDeviations[digit].filter((v):v is number=>v!==null);
    return 1/(1+mean(deviations.map(Math.abs)));
  });
  const equilibriumConvergence = DIGITS.map((_,digit) => {
    const changes = currentDeviations[digit].flatMap((current,index) => {
      const previousValue = priorDeviations[digit][index];
      if (current===null || previousValue===null) return [];
      return [Math.abs(previousValue)-Math.abs(current)];
    });
    return changes.length ? clamp01(0.5+mean(changes)/4) : 0.5;
  });

  const rawComponents = [
    poolVotes.map(v=>v/INTEGRATED_POOL_IDS.length),
    contourLevel.map(v=>v??0),
    contourMovement.map(v=>v??0),
    equilibriumStability,
    equilibriumConvergence,
  ];
  const rankedComponents = rawComponents.map(percentileRanks);
  const weightTotal = Object.values(weights).reduce((a,b)=>a+Math.max(0,b),0) || 1;
  const weightValues = [weights.poolSupport,weights.contourLevel,weights.contourMovement,weights.equilibriumStability,weights.equilibriumConvergence].map(v=>Math.max(0,v)/weightTotal);
  const ranking = DIGITS.map((digit,index):SignalBreakdown=>({
    digit,
    poolVotes: poolVotes[index],
    poolSupport: poolVotes[index]/INTEGRATED_POOL_IDS.length,
    contourLevel: contourLevel[index],
    contourMovement: contourMovement[index],
    contourDirection: contourDirection[index],
    equilibriumBias: equilibriumBias[index],
    equilibriumStability: equilibriumStability[index],
    equilibriumConvergence: equilibriumConvergence[index],
    compositeScore: rankedComponents.reduce((sum,component,i)=>sum+component[index]*weightValues[i],0),
  })).sort((a,b)=>b.compositeScore-a.compositeScore||a.digit-b.digit);

  return {
    position, poolSize:k, historyCount, pools, ranking, windows, contourWindow,
    warnings: [
      "Exploratory ranking overlay; it does not establish calibrated probabilities or guarantee a draw outcome.",
      "Contour Z is normalized independently within each pool and position; color ratios must not be compared as absolute counts across pools.",
      "Equilibrium deviation is descriptive and does not assume that hot digits must cool or cold digits must recover.",
      "The 14 pool outputs are preserved; this layer only adds a combined ranking for variable candidate budgets.",
      "Historical walk-forward evaluation and a frozen prospective ledger are required before promoting weights or changing production pools.",
    ],
  };
}

/** Candidate sets at several budgets, all drawn from the same combined ranking. */
export function buildIntegratedBudgets(position: IntegratedPosition, budgets: number[] = [2,3,4,5,6,8,10]) {
  return [...new Set(budgets)].filter(k=>Number.isInteger(k)&&k>=1&&k<=10).sort((a,b)=>a-b)
    .map(size=>({size,digits:position.ranking.slice(0,size).map(row=>row.digit)}));
}

/** Strict chronological evaluation: each target uses only earlier draws. */
export function evaluateIntegratedCoverage(
  draws: Draw[],
  position: Pos,
  budget: number,
  minTrain = 150,
  options: { contourWindow?: number; equilibriumWindows?: number[]; weights?: Partial<SignalWeights> } = {},
) {
  const k=Math.max(1,Math.min(10,Math.floor(budget)));
  let tested=0,hits=0;
  const byDraw: {drawId:number;winner:Digit;selected:Digit[];hit:boolean}[]=[];
  for(let i=Math.max(2,minTrain);i<draws.length;i++){
    const prior=draws.slice(0,i).map(draw=>draw.digits[position]);
    const result=buildIntegratedPosition(prior,position,k,options);
    const selected=result.ranking.slice(0,k).map(row=>row.digit);
    const winner=draws[i].digits[position],hit=selected.includes(winner);
    tested++;if(hit)hits++;
    byDraw.push({drawId:draws[i].drawId,winner,selected,hit});
  }
  return {position,budget:k,tested,hits,hitRate:tested?hits/tested:null,uniformReference:k/10,byDraw,
    warning:"Walk-forward descriptive result; compare against empirical and uniform baselines and adjust for repeated testing."};
}
