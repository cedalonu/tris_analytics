import { buildAdaptiveSelection } from "./adaptive-selection-engine";
import type { Digit, Pos } from "../research-core";

export type R3MotorName = "M0" | "M1" | "M2" | "M3";
export type R3MotorProposalOptions = { motorWeight?: number; strategyWeight?: number; motors?: R3MotorName[]; motorWindow?: number };
export type R3MotorProposal = {
  digits: Digit[];
  baselineDigits: Digit[];
  motorIncrements: Record<R3MotorName, Digit>;
  motorRankings: Record<R3MotorName, Digit[]>;
  motorWeight: number;
  strategyWeight: number;
  strategyRegime: string;
};

const DIGITS: Digit[] = [0,1,2,3,4,5,6,7,8,9];
const MOTOR_NAMES: R3MotorName[] = ["M0","M1","M2","M3"];
const circularDistance = (a:number,b:number) => Math.min((a-b+10)%10,(b-a+10)%10);

function solveLinear(matrix:number[][], values:number[]):number[]|null {
  const n=values.length, augmented=matrix.map((row,i)=>[...row,values[i]]);
  for(let i=0;i<n;i++){
    let pivot=i;
    for(let j=i+1;j<n;j++) if(Math.abs(augmented[j][i])>Math.abs(augmented[pivot][i])) pivot=j;
    if(Math.abs(augmented[pivot][i])<1e-12) return null;
    [augmented[i],augmented[pivot]]=[augmented[pivot],augmented[i]];
    const divisor=augmented[i][i];
    for(let k=i;k<=n;k++) augmented[i][k]/=divisor;
    for(let j=0;j<n;j++) if(j!==i){
      const factor=augmented[j][i];
      for(let k=i;k<=n;k++) augmented[j][k]-=factor*augmented[i][k];
    }
  }
  return augmented.map(row=>row[n]);
}

/** Extrapolates a circular base-10 increment series with polynomial degree 0..3. */
function polynomialForecast(series:number[], degree:number):Digit {
  if(!series.length) return 0;
  if(series.length===1) return series[0] as Digit;
  const unwrapped:number[]=[series[0]];
  for(let i=1;i<series.length;i++){
    let delta=(series[i]-series[i-1]+10)%10;
    if(delta>5) delta-=10;
    else if(delta===5) delta=-5;
    unwrapped[i]=unwrapped[i-1]+delta;
  }
  const size=degree+1, denominator=Math.max(1,series.length-1);
  const normal=Array.from({length:size},()=>Array(size).fill(0));
  const rhs=Array(size).fill(0);
  for(let i=0;i<series.length;i++){
    const x=i/denominator, powers=[1];
    for(let k=1;k<=2*degree;k++) powers[k]=powers[k-1]*x;
    for(let j=0;j<size;j++){
      rhs[j]+=unwrapped[i]*powers[j];
      for(let k=0;k<size;k++) normal[j][k]+=powers[j+k];
    }
  }
  const coefficients=solveLinear(normal,rhs);
  if(!coefficients) return series.at(-1) as Digit;
  const x=series.length/denominator;
  let value=0;
  for(let j=degree;j>=0;j--) value=value*x+coefficients[j];
  return (((Math.round(value)%10)+10)%10) as Digit;
}

export function buildR3MotorRankings(history:Digit[], motorWindow=0):Record<R3MotorName,Digit[]> {
  if(!history.length) throw new Error("Historial R3 vacío.");
  if(!Number.isInteger(motorWindow)||motorWindow<0) throw new Error("Ventana R3 inválida.");
  const increments=history.slice(1).map((digit,index)=>((digit-history[index]+10)%10) as Digit);
  const series=motorWindow>0?increments.slice(-motorWindow):increments;
  return Object.fromEntries(MOTOR_NAMES.map(name=>[name,rankByMotor(series,name).ranking.map(increment=>((history.at(-1)!+increment)%10) as Digit)])) as Record<R3MotorName,Digit[]>;
}

function rankByMotor(series:number[], motor:R3MotorName):{increment:Digit;ranking:Digit[]} {
  const degree=Number(motor.slice(1));
  const increment=polynomialForecast(series,degree);
  const ranking=[...DIGITS].sort((a,b)=>
    circularDistance(a,increment)-circularDistance(b,increment)||a-b
  );
  return {increment,ranking};
}

/**
 * R3 experiment: retain the V3 Consenso + Equilibrio blend as a supporting signal,
 * while the M0-M3 base-10 increment-series generator becomes the primary selector.
 * The selector ranks all ten possible next digits and returns exactly five distinct
 * candidates. No random values, future outcomes, or target-draw data are used.
 */
export function buildR3MotorProposal(
  history:Digit[],
  position:Pos=2,
  poolSize=3,
  options:R3MotorProposalOptions={},
):R3MotorProposal {
  if(!history.length) throw new Error("R3 requiere al menos un dígito histórico.");
  if(history.some(d=>!Number.isInteger(d)||d<0||d>9)) throw new Error("Historial R3 inválido.");
  const motorWindow=options.motorWindow??0;
  const selectedMotors=options.motors??MOTOR_NAMES;
  if(!selectedMotors.length||selectedMotors.some(name=>!MOTOR_NAMES.includes(name))||new Set(selectedMotors).size!==selectedMotors.length) throw new Error("Selección de motores R3 inválida.");
  const motorRankings=buildR3MotorRankings(history,motorWindow);
  const increments=history.slice(1).map((digit,index)=>((digit-history[index]+10)%10) as Digit);
  const motorSeries=motorWindow>0?increments.slice(-motorWindow):increments;
  const motorIncrements=Object.fromEntries(MOTOR_NAMES.map(name=>[name,rankByMotor(motorSeries,name).increment])) as Record<R3MotorName,Digit>;

  const requestedMotorWeight=options.motorWeight??0.7;
  const requestedStrategyWeight=options.strategyWeight??0.3;
  if(!Number.isFinite(requestedMotorWeight)||!Number.isFinite(requestedStrategyWeight)||requestedMotorWeight<0||requestedStrategyWeight<0||(requestedMotorWeight+requestedStrategyWeight)<=0) throw new Error("Pesos R3 inválidos.");
  const weightTotal=requestedMotorWeight+requestedStrategyWeight;
  const motorWeight=requestedMotorWeight/weightTotal, strategyWeight=requestedStrategyWeight/weightTotal;
  const strategy=strategyWeight>0?buildAdaptiveSelection(history,position,poolSize,[5]):null;
  const consensus=strategy?.proposals.find(p=>p.kind==="pool-consensus")?.ranking.map(row=>row.digit)??DIGITS;
  const equilibrium=strategy?.proposals.find(p=>p.kind==="equilibrium")?.ranking.map(row=>row.digit)??DIGITS;
  const baselineScores=Array(10).fill(0);
  if(strategy) [consensus,equilibrium].forEach(ranking=>ranking.forEach((digit,index)=>{
    baselineScores[digit]+=10-index;
  }));
  const baselineRanking=[...DIGITS].sort((a,b)=>
    baselineScores[b]-baselineScores[a]||a-b
  );
  const motorScores=Array(10).fill(0);
  for(const name of selectedMotors){
    motorRankings[name].forEach((digit,index)=>{motorScores[digit]+=(10-index)/10;});
  }
  const maxMotorScore=selectedMotors.length;
  const strategyScores=Array(10).fill(0);
  if(strategy) baselineRanking.forEach((digit,index)=>{strategyScores[digit]=(10-index)/10;});
  const finalRanking=[...DIGITS].sort((a,b)=>{
    const scoreA=motorWeight*(motorScores[a]/maxMotorScore)+strategyWeight*strategyScores[a];
    const scoreB=motorWeight*(motorScores[b]/maxMotorScore)+strategyWeight*strategyScores[b];
    return scoreB-scoreA||a-b;
  });
  const digits=finalRanking.slice(0,5);
  return {
    digits,
    baselineDigits:strategy?baselineRanking.slice(0,5):[],
    motorIncrements,
    motorRankings,
    motorWeight,
    strategyWeight,
    strategyRegime:strategy?.context.regime??"motor-only",
  };
}
