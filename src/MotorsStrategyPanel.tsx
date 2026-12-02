import React,{useMemo} from "react";

type MotorDraw={drawId:number;date?:string;digits:number[]};
const MOTOR_NAMES=["M0","M1","M2","M3","M9-k2","M11-k2","M11-k3"] as const;
type MotorName=typeof MOTOR_NAMES[number];
const POSITIONS=[0,1,2,3,4] as const;
const circularDistance=(a:number,b:number)=>Math.min((a-b+10)%10,(b-a+10)%10);

function solveLinear(matrix:number[][],values:number[]):number[]|null{
 const n=values.length,matrixAug=matrix.map((row,i)=>[...row,values[i]]);
 for(let i=0;i<n;i++){
  let pivot=i;
  for(let j=i+1;j<n;j++)if(Math.abs(matrixAug[j][i])>Math.abs(matrixAug[pivot][i]))pivot=j;
  if(Math.abs(matrixAug[pivot][i])<1e-12)return null;
  [matrixAug[i],matrixAug[pivot]]=[matrixAug[pivot],matrixAug[i]];
  const divisor=matrixAug[i][i];
  for(let k=i;k<=n;k++)matrixAug[i][k]/=divisor;
  for(let j=0;j<n;j++)if(j!==i){const factor=matrixAug[j][i];for(let k=i;k<=n;k++)matrixAug[j][k]-=factor*matrixAug[i][k];}
 }
 return matrixAug.map(row=>row[n]);
}
function polynomialForecast(series:number[],degree:number):number{
 const unwrapped=new Array<number>(series.length);unwrapped[0]=series[0];
 for(let i=1;i<series.length;i++){let delta=(series[i]-series[i-1]+10)%10;if(delta>5)delta-=10;else if(delta===5)delta=-5;unwrapped[i]=unwrapped[i-1]+delta;}
 const size=degree+1,normal=Array.from({length:size},()=>Array(size).fill(0)),rhs=Array(size).fill(0),denominator=series.length-1;
 for(let i=0;i<series.length;i++){const x=i/denominator,powers=[1];for(let k=1;k<=2*degree;k++)powers[k]=powers[k-1]*x;for(let j=0;j<size;j++){rhs[j]+=unwrapped[i]*powers[j];for(let k=0;k<size;k++)normal[j][k]+=powers[j+k];}}
 const coefficients=solveLinear(normal,rhs);if(!coefficients)return 0;
 const x=series.length/denominator;let value=0;for(let j=degree;j>=0;j--)value=value*x+coefficients[j];
 return ((Math.round(value)%10)+10)%10;
}
function rankMotor(series:number[],motor:MotorName):number[]{
 if(motor==="M0"||motor==="M1"||motor==="M2"||motor==="M3"){
  const prediction=polynomialForecast(series,Number(motor.slice(1)));
  return Array.from({length:10},(_,digit)=>digit).sort((a,b)=>circularDistance(a,prediction)-circularDistance(b,prediction)||a-b);
 }
 const counts=Array(10).fill(0),n=series.length;
 if(motor==="M9-k2"){
  let found=0;
  for(let i=2;i<n;i++)if(series[i-2]===series[n-2]&&series[i-1]===series[n-1]){counts[series[i]]++;found++;}
  if(!found)for(let i=1;i<n;i++)if(series[i-1]===series[n-1]){counts[series[i]]++;found++;}
  if(!found)series.forEach(digit=>counts[digit]++);
 }else{
  const context=motor==="M11-k2"?2:3;let minimum=Infinity;const nearest:number[]=[];
  for(let i=context;i<n;i++){let distance=0;for(let j=0;j<context;j++)distance+=circularDistance(series[i-context+j],series[n-context+j]);if(distance<minimum){minimum=distance;nearest.length=0;}if(distance===minimum)nearest.push(series[i]);}
  if(nearest.length)nearest.forEach(digit=>counts[digit]++);else series.forEach(digit=>counts[digit]++);
 }
 return Array.from({length:10},(_,digit)=>digit).sort((a,b)=>counts[b]-counts[a]||a-b);
}
function expandRoundRobin(rankings:number[][],limit=4):number[]{
 const output:number[]=[];
 for(let rank=0;rank<10&&output.length<limit;rank++)for(let motor=0;motor<rankings.length&&output.length<limit;motor++){const digit=rankings[motor][rank];if(!output.includes(digit))output.push(digit);}
 return output;
}
type SelectedMotor={name:MotorName;score:number;top5_60:number;top5_20:number};
function selectMotors(hitCache:Uint8Array[],target:number):SelectedMotor[]{
 return MOTOR_NAMES.map((name,index)=>{
  const from60=Math.max(4,target-60),from20=Math.max(4,target-20);let hits60=0,hits20=0;
  for(let i=from60;i<target;i++)hits60+=hitCache[index][i]??0;
  for(let i=from20;i<target;i++)hits20+=hitCache[index][i]??0;
  const n60=Math.max(1,target-from60),n20=Math.max(1,target-from20),rate60=hits60/n60,rate20=hits20/n20;
  return {name,score:.7*rate60+.3*rate20,top5_60:rate60,top5_20:rate20};
 }).sort((a,b)=>b.score-a.score||MOTOR_NAMES.indexOf(a.name)-MOTOR_NAMES.indexOf(b.name)).slice(0,4);
}
type PositionForecast={position:number;lastDigit:number;motors:SelectedMotor[];increments:number[];digits:number[]};
type PositionBacktest={position:number;actualIncrement:number;candidates:number[];hit:boolean};
type BacktestDraw={drawId:number;date?:string;result:string;positions:PositionBacktest[];hits:number};
export function buildMotorReport(draws:MotorDraw[],evaluationWindow=20,candidateCount=4){
 const sorted=[...draws].filter(draw=>draw.digits?.length===5&&draw.digits.every(d=>Number.isInteger(d)&&d>=0&&d<=9)).sort((a,b)=>a.drawId-b.drawId);
 if(sorted.length<82)return null;
 const count=sorted.length,series=POSITIONS.map(position=>sorted.slice(1).map((draw,index)=>(draw.digits[position]-sorted[index].digits[position]+10)%10));
 const evaluationStart=Math.max(4,series[0].length-evaluationWindow),rankStart=Math.max(4,evaluationStart-60);
 const rankCache=POSITIONS.map(()=>MOTOR_NAMES.map(()=>new Array<number[]>(count)));
 const hitCache=POSITIONS.map(()=>MOTOR_NAMES.map(()=>new Uint8Array(count)));
 for(let position=0;position<5;position++){
  const values=series[position];
  for(let target=rankStart;target<values.length;target++){
   const prefix=values.slice(0,target),actual=values[target];
   for(let motor=0;motor<MOTOR_NAMES.length;motor++){const ranking=rankMotor(prefix,MOTOR_NAMES[motor]);rankCache[position][motor][target]=ranking;hitCache[position][motor][target]=ranking.slice(0,5).includes(actual)?1:0;}
  }
 }
 const backtest:BacktestDraw[]=[];
 for(let target=evaluationStart;target<series[0].length;target++){
  const positions:PositionBacktest[]=[];
  for(let position=0;position<5;position++){
   const selected=selectMotors(hitCache[position],target),rankings=selected.map(motor=>rankCache[position][MOTOR_NAMES.indexOf(motor.name)][target]);
   const candidates=expandRoundRobin(rankings,candidateCount),actualIncrement=series[position][target];
   positions.push({position:position+1,actualIncrement,candidates,hit:candidates.includes(actualIncrement)});
  }
  backtest.push({drawId:sorted[target+1].drawId,date:sorted[target+1].date,result:sorted[target+1].digits.join(""),positions,hits:positions.filter(row=>row.hit).length});
 }
 const target=series[0].length,forecast:PositionForecast[]=POSITIONS.map(position=>{
  const selected=selectMotors(hitCache[position],target),rankings=selected.map(motor=>rankMotor(series[position],motor.name));
  const increments=expandRoundRobin(rankings,candidateCount),lastDigit=sorted.at(-1)!.digits[position];
  return {position:position+1,lastDigit,motors:selected,increments,digits:increments.map(increment=>(lastDigit+increment)%10)};
 });
 return {latest:sorted.at(-1)!,nextDraw:sorted.at(-1)!.drawId+1,forecast,backtest,totalHits:backtest.reduce((sum,row)=>sum+row.hits,0),byPosition:POSITIONS.map(position=>backtest.filter(row=>row.positions[position].hit).length),datasetCount:sorted.length};
}
const pct=(value:number)=>((value*100).toFixed(1)+"%");
export default function MotorsStrategyPanel({draws,sourceVerified,snapshotSha256,onClose}:{draws:MotorDraw[];sourceVerified:boolean;snapshotSha256?:string;onClose:()=>void}){
 const report=useMemo(()=>buildMotorReport(draws),[draws]);
 return <div className="fixed inset-0 z-[240] flex items-center justify-center bg-[#030712]/95 p-2 md:p-5">
  <div className="flex max-h-[96vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-amber-800/60 bg-slate-950 shadow-2xl">
   <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-800 p-3 md:p-4">
    <div><div className="text-[10px] font-black uppercase tracking-[.2em] text-amber-300">TRIS · estrategia determinista</div><h2 className="mt-1 text-xl font-black text-white">Motores · incrementos base 10</h2><p className="mt-1 text-[10px] text-slate-400">4 motores por posición · cuatro incrementos únicos · expansor por rondas · selección 70/30</p></div>
    <button onClick={onClose} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800">Volver al dashboard ×</button>
   </header>
   {!report?<div className="m-4 rounded-xl border border-amber-800/50 p-4 text-sm text-amber-200">Se requieren al menos 82 sorteos válidos para reconstruir el desempeño walk-forward de 20 sorteos con una ventana previa de 60.</div>:<>
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 md:p-4">
     <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500"><span>Último sorteo disponible: <b className="text-slate-200">#{report.latest.drawId} · {report.latest.digits.join("")}</b> · {report.latest.date??"fecha no disponible"} · siguiente objetivo #{report.nextDraw}</span><span className={sourceVerified?"text-emerald-300":"text-amber-300"}>{sourceVerified?"Fuente canónica verificada":"Fuente no verificada"} · SHA {snapshotSha256?.slice(0,12)??"no disponible"}</span></div>
     <section className="rounded-xl border border-amber-800/40 bg-amber-950/10 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold text-amber-200">Predicción para el sorteo #{report.nextDraw}</h3><p className="text-[10px] text-slate-500">Los candidatos son incrementos sobre el dígito del último sorteo. La segunda fila muestra los dígitos finales resultantes.</p></div><span className="rounded-full border border-amber-700/50 px-2 py-1 text-[9px] text-amber-200">Experimental · V2 reconstruida</span></div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
       {report.forecast.map(row=><article key={row.position} className="rounded-lg border border-slate-800 bg-slate-950/80 p-2">
        <div className="flex items-center justify-between"><b className="text-xs text-amber-200">R{row.position}</b><span className="text-[9px] text-slate-500">Origen {row.lastDigit}</span></div>
        <div className="mt-2 text-[9px] uppercase tracking-wider text-slate-500">Incrementos</div><div className="mt-1 flex flex-wrap gap-1">{row.increments.map((digit,i)=><span key={i} className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-amber-500/40 bg-amber-500/10 font-mono text-xs font-bold text-amber-100">{digit}</span>)}</div>
        <div className="mt-2 text-[9px] uppercase tracking-wider text-slate-500">Dígitos candidatos</div><div className="mt-1 flex flex-wrap gap-1">{row.digits.map((digit,i)=><span key={i} className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-cyan-500/40 bg-cyan-500/10 font-mono text-xs font-bold text-cyan-100">{digit}</span>)}</div>
        <div className="mt-2 border-t border-slate-800 pt-2"><div className="mb-1 text-[9px] text-slate-500">Motores seleccionados · score 70/30</div>{row.motors.map(motor=><div key={motor.name} className="flex justify-between gap-1 text-[9px]"><span className="font-semibold text-slate-300">{motor.name}</span><span className="tabular-nums text-slate-500">{pct(motor.score)} <span className="text-slate-600">({pct(motor.top5_60)} / {pct(motor.top5_20)})</span></span></div>)}</div>
       </article>)}
      </div>
     </section>
     <section className="rounded-xl border border-emerald-800/40 bg-emerald-950/10 p-3">
      <div className="flex flex-wrap items-end justify-between gap-2"><div><h3 className="text-sm font-bold text-emerald-200">Desempeño walk-forward · últimos 20 sorteos</h3><p className="text-[10px] text-slate-500">Concursos #{report.backtest[0]?.drawId}–#{report.backtest.at(-1)?.drawId} · 4 candidatos por posición · cada motor solo conoce el pasado.</p></div><div className="text-right"><div className="text-2xl font-black text-emerald-200">{report.totalHits}/100</div><div className="text-[10px] text-slate-400">{pct(report.totalHits/100)} de posiciones incluidas</div></div></div>
      <div className="mt-3 grid grid-cols-5 gap-1.5">{report.byPosition.map((hits,index)=><div key={index} className="rounded-lg border border-slate-800 bg-slate-950 p-2 text-center"><div className="text-[10px] text-slate-400">R{index+1}</div><div className="text-lg font-black text-white">{hits}/20</div><div className="text-[9px] text-slate-500">{pct(hits/20)}</div></div>)}</div>
      <div className="mt-3 overflow-x-auto rounded-lg border border-slate-800"><table className="w-full min-w-[900px] text-[10px]"><thead className="sticky top-0 bg-slate-900 text-slate-400"><tr><th className="p-2 text-left">Concurso</th><th className="p-2">Resultado</th>{POSITIONS.map(position=><th key={position} className="p-2">R{position+1} · incremento real / pool</th>)}<th className="p-2">Aciertos</th></tr></thead><tbody>{[...report.backtest].reverse().map(draw=><tr key={draw.drawId} className="border-t border-slate-800/80"><td className="p-2 font-mono text-slate-300">#{draw.drawId}</td><td className="p-2 text-center font-mono font-bold text-white">{draw.result}</td>{draw.positions.map(position=><td key={position.position} className="p-2 text-center"><div className="font-mono text-slate-300">{position.actualIncrement} <span className={position.hit?"font-bold text-emerald-300":"text-rose-300"}>{position.hit?"✓":"×"}</span></div><div className="mt-0.5 font-mono text-[9px] text-slate-500">{position.candidates.join(" · ")}</div></td>)}<td className="p-2 text-center font-bold text-emerald-200">{draw.hits}/5</td></tr>)}</tbody></table></div>
     </section>
     <section className="rounded-xl border border-slate-800 bg-slate-900/30 p-3"><h3 className="text-xs font-bold text-slate-200">Reglas de reproducción</h3><div className="mt-2 grid gap-2 text-[10px] text-slate-400 sm:grid-cols-2"><p>• M0–M3: extrapolación polinómica de incrementos circulares desenrollados, grados 0–3.</p><p>• M9-k2: Markov de contexto 2, fallback a contexto 1 y después frecuencia global.</p><p>• M11-k2 / M11-k3: vecinos históricos de menor distancia circular, empate por frecuencia y dígito.</p><p>• Selección de cuatro motores: 70% Top 5 de los últimos 60 y 30% Top 5 de los últimos 20. Empates por orden fijo.</p><p>• Expansor por rondas: primer rango de cada motor, segundo rango de cada motor y así sucesivamente; elimina duplicados hasta cuatro.</p><p>• El cero se conserva. El dígito final es (dígito anterior + incremento) módulo 10.</p></div><p className="mt-3 border-t border-slate-800 pt-2 text-[10px] text-amber-200/70">Reconstrucción experimental V2 de la especificación acordada; no es una reproducción certificada de una versión anterior ni una probabilidad calibrada. Los 20 sorteos son una prueba retrospectiva corta, no evidencia de ventaja estable.</p></section>
    </div>
   </>}
  </div>
 </div>;
}
