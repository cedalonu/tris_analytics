import { appendFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { buildV4Report } from "../src/HybridV4Panel";

type Draw = { drawId: number; digits: number[]; date?: string };
type BaseRow = { drawId: number; result: string; actual: number[]; rankings: number[][] };
type FrozenRow = { drawId: number; createdFromDrawId: number; rankings: number[][] };
const SOURCE = "https://raw.githubusercontent.com/pakinja/pakin/master/Tris.csv";
const TRAIN = 1000, TEST = 300, REFRESH = 40, V4_POOL_SIZE = 3, BUDGET = 5;
const CONFIG = [
  { window: 100, priorStrength: 20 }, { window: 100, priorStrength: 50 },
  { window: 300, priorStrength: 50 }, { window: 1000, priorStrength: 20 },
  { window: 100, priorStrength: 5 }
];
const MODES = [{ id: "T4", label: "Últimos 4 (R2–R5)", positions: [1,2,3,4] },
  { id: "T3", label: "Últimos 3 (R3–R5)", positions: [2,3,4] },
  { id: "T2", label: "Últimos 2 (R4–R5)", positions: [3,4] }];
const BUDGETS = [1,3,5,10,20];
const PRIZES: Record<string,number> = { T4:5000, T3:500, T2:50 };

function parseCsv(raw: string): Draw[] {
  const lines = raw.trim().split(/\r?\n/), headers = lines[0].split(",");
  const ix = (name: string) => headers.indexOf(name);
  return lines.slice(1).map(line => {
    const c = line.split(",");
    return { drawId: Number(c[ix("CONCURSO")]), date: c[ix("FECHA")],
      digits: ["R1","R2","R3","R4","R5"].map(k => Number(c[ix(k)])) };
  }).filter(d => Number.isInteger(d.drawId) && d.digits.length === 5 &&
    d.digits.every(x => Number.isInteger(x) && x >= 0 && x <= 9))
    .sort((a,b) => a.drawId-b.drawId);
}
function calibrate(rows: BaseRow[], p: number): number[][] {
  const cfg = CONFIG[p], train = rows.slice(-cfg.window);
  if (train.length !== cfg.window) throw Error("V5 requiere historial suficiente para R"+(p+1));
  const op = Array.from({length:10},()=>Array(10).fill(0));
  const hit = Array.from({length:10},()=>Array(10).fill(0)), base = Array(10).fill(0);
  for (const row of train) {
    base[row.actual[p]]++;
    for (let r=0;r<10;r++) { const d=row.rankings[p][r]; op[d][r]++; if (row.actual[p]===d) hit[d][r]++; }
  }
  return Array.from({length:10},(_,d)=>Array.from({length:10},(_,r)=>
    (hit[d][r]+cfg.priorStrength*base[d]/cfg.window)/(op[d][r]+cfg.priorStrength)));
}
function correct(ranking: number[], scores: number[][]): number[] {
  return ranking.map((d,i)=>({d,i,s:scores[d][i]}))
    .sort((a,b)=>b.s-a.s||a.i-b.i||a.d-b.d).map(x=>x.d);
}
function combos(rankings: number[][], positions: number[]) {
  const out: { code:string; score:number }[] = [];
  const visit = (depth:number, code:string, score:number) => {
    if (depth===positions.length) { out.push({code,score}); return; }
    const ranking=rankings[positions[depth]];
    for (let i=0;i<5;i++) visit(depth+1,code+ranking[i],score+(10-i));
  };
  visit(0,"",0);
  return out.sort((a,b)=>b.score-a.score||a.code.localeCompare(b.code));
}
function evaluate(rows: FrozenRow[], actual: number[][]) {
  const out:any[]=[];
  for (const mode of MODES) {
    const byBudget = BUDGETS.map(k => {
      let hits=0, total=0;
      const folds = Array.from({length:10},(_,fold)=>({fold:fold+1,n:0,hits:0}));
      rows.forEach((row,t)=>{
        const list=combos(row.rankings,mode.positions).slice(0,k);
        const target=mode.positions.map(p=>actual[t][p]).join("");
        const won=list.some(x=>x.code===target);
        hits+=Number(won); total++;
        folds[Math.floor(t/30)].n++; folds[Math.floor(t/30)].hits+=Number(won);
      });
      const gross=hits*PRIZES[mode.id], cost=k*total, net=gross-cost;
      const randomExpectedGross=k*total*PRIZES[mode.id]/(10**mode.positions.length);
      return {ticketsPerDraw:k,costPerDraw:k,hits,total,hitRate:hits/total,
        grossPrize:gross,netProfit:net,roi:net/cost,
        randomExpectedGross,randomExpectedNet:randomExpectedGross-cost,folds};
    });
    const perPosition=mode.positions.map(p=>{
      const hits=rows.reduce((n,row,t)=>n+Number(row.rankings[p].slice(0,5).includes(actual[t][p])),0);
      return {position:"R"+(p+1),top5Hits:hits,draws:rows.length,rate:hits/rows.length};
    });
    const independenceProduct=perPosition.reduce((n,x)=>n*x.rate,1);
    out.push({id:mode.id,label:mode.label,positions:mode.positions.map(p=>"R"+(p+1)),
      candidateSpace:5**mode.positions.length,perPosition,independenceProduct,
      observedJointTop5Rate:byBudget.find(x=>x.ticketsPerDraw===5)!.hitRate,
      budgetResults:byBudget});
  }
  const mixed:any[]=[];
  for (const totalBudget of BUDGETS) {
    for (let t4=0;t4<=totalBudget;t4++) for (let t3=0;t3<=totalBudget-t4;t3++) {
      const t2=totalBudget-t4-t3, allocation={T4:t4,T3:t3,T2:t2};
      let gross=0, wins={T4:0,T3:0,T2:0};
      const folds=Array.from({length:10},(_,fold)=>({fold:fold+1,n:0,gross:0}));
      rows.forEach((row,t)=>{
        for (const mode of MODES) {
          const k=allocation[mode.id as keyof typeof allocation];
          if (!k) continue;
          const list=combos(row.rankings,mode.positions).slice(0,k);
          const target=mode.positions.map(p=>actual[t][p]).join("");
          if (list.some(x=>x.code===target)) {
            gross+=PRIZES[mode.id]; wins[mode.id as keyof typeof wins]++;
            folds[Math.floor(t/30)].gross+=PRIZES[mode.id];
          }
        }
        folds[Math.floor(t/30)].n++;
      });
      const cost=totalBudget*rows.length, net=gross-cost;
      const randomExpectedGross=totalBudget*rows.length*0.5;
      mixed.push({totalTicketsPerDraw:totalBudget,allocation,grossPrize:gross,cost,netProfit:net,roi:net/cost,
        randomExpectedGross,randomExpectedNet:randomExpectedGross-cost,excessVsRandom:gross-randomExpectedGross,wins,folds});
    }
  }
  const bestByBudget=BUDGETS.map(b=>mixed.filter(x=>x.totalTicketsPerDraw===b).sort((a,b)=>b.netProfit-a.netProfit||b.roi-a.roi).slice(0,5));
  return {modes:out,mixedPortfolios:mixed,bestMixedAllocations:bestByBudget};
}
async function main() {
  const response=await fetch(SOURCE,{cache:"no-store"});
  if(!response.ok) throw Error("Tris.csv HTTP "+response.status);
  const csv=await response.text(), sourceSha256=createHash("sha256").update(csv,"utf8").digest("hex");
  const draws=parseCsv(csv), needed=TRAIN+TEST;
  if(draws.length<needed+82) throw Error("Historial insuficiente para 1,000 rankings de calibración + 300 concursos.");
  const targetDraws=draws.slice(-TEST);
  for(let i=1;i<targetDraws.length;i++) if(targetDraws[i].drawId!==targetDraws[i-1].drawId+1)
    throw Error("Los 300 concursos de evaluación no son consecutivos.");
  // V4 only emits the final evaluationWindow rows and needs 82 warm-up draws.
  // Passing the full 26k+ history makes each of 1,300 walk-forward steps rescan
  // the entire archive; retain only the exact warm-up + evaluation slice.
  const modelDraws=draws.slice(-(needed+82));
  const base=buildV4Report(modelDraws,V4_POOL_SIZE,BUDGET,needed,{includeR5Diagnostics:false,includeExtendedComparison:false}) as any;
  if(!base||!Array.isArray(base.backtest)||base.backtest.length!==needed)
    throw Error("V4 no devolvió los 1,300 rankings base requeridos.");
  const baseRows=base.backtest as BaseRow[];
  let calibration=Array.from({length:5},(_,p)=>calibrate(baseRows.slice(0,TRAIN),p));
  const frozen:FrozenRow[]=[];
  for(let t=0;t<TEST;t++) {
    const row=baseRows[TRAIN+t];
    const rankings=Array.from({length:5},(_,p)=>correct(row.rankings[p],calibration[p]));
    frozen.push({drawId:row.drawId,createdFromDrawId:row.drawId-1,rankings});
    // Reproduce the V5 worker's real 40-output calibration refresh cadence.
    if((t+1)%REFRESH===0) {
      const available=baseRows.slice(0,TRAIN+t+1).slice(-TRAIN);
      calibration=Array.from({length:5},(_,p)=>calibrate(available,p));
    }
  }
  const frozenInput={schema:"tris-v5-terminal-frozen-v1",source:"HybridV5.worker.ts rolling calibration protocol",
    sourceSha256,snapshotDrawCutoff:draws.at(-1)!.drawId,initialCalibrationDraws:TRAIN,
    calibrationRefreshEvery:REFRESH,configuration:CONFIG,
    firstTargetDrawId:frozen[0].drawId,lastTargetDrawId:frozen.at(-1)!.drawId,rows:frozen};
  await writeFile("tris-v5-terminal-frozen-input.json",JSON.stringify(frozenInput,null,2)+"\n");
  const frozenRead=JSON.parse(await (await import("node:fs/promises")).readFile("tris-v5-terminal-frozen-input.json","utf8"));
  const actual=targetDraws.map(d=>d.digits);
  const evaluation=evaluate(frozenRead.rows,actual);
  const results=evaluation.modes;
  const report={study:"V5-Terminal · cobertura conjunta de sufijos",
    sourceSha256,frozenInputSha256:createHash("sha256").update(JSON.stringify(frozenInput)).digest("hex"),
    frozenInputSchema:frozenInput.schema,firstDrawId:targetDraws[0].drawId,lastDrawId:targetDraws.at(-1)!.drawId,
    evaluatedDraws:TEST,folds:10,foldSize:30,modelWarmupDraws:82,modelHistoryRows:modelDraws.length,initialCalibrationDraws:TRAIN,
    calibrationRefreshEvery:REFRESH,rankings:"V5 congelado; 5 candidatos por posición; combinaciones exhaustivas dentro del espacio 5^L, ordenadas por suma Borda V5; desempate lexicográfico.",
    ticketCostAssumption:"1 MXN por combinación exacta. Premios brutos oficiales publicados: Directa 4=$5,000; Directa 3=$500; Par Final=$50 por peso. No se aplican retenciones fiscales.",
    prizeSource:"https://www.loterianacional.gob.mx/Tris/Tris",
    results,mixedPortfolios:evaluation.mixedPortfolios,bestMixedAllocations:evaluation.bestMixedAllocations};
  await writeFile("tris-v5-terminal-report.json",JSON.stringify(report,null,2)+"\n");
  const lines=["# V5-Terminal · cobertura conjunta de sufijos","","Evaluación congelada: concursos #"+report.firstDrawId+"–#"+report.lastDrawId+" ("+TEST+" sorteos, 10 bloques de 30). V5: calibración inicial de 1,000 rankings y renovación cada 40 salidas.","",
    "**Regla:** para cada modalidad se generan todas las combinaciones del Top 5 V5 por posición (T4=625, T3=125, T2=25) y se ordenan por suma Borda. La cobertura se mide sobre el sufijo real completo; no se multiplican aciertos marginales.",
    "","| Modalidad | Candidatos | Tickets/sorteo | Aciertos conjuntos | Cobertura | Gasto acumulado | Premio bruto | Neto | ROI |","|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ...results.flatMap((r:any)=>r.budgetResults.map((b:any)=>"| "+r.id+" | "+r.candidateSpace+" | "+b.ticketsPerDraw+" | "+b.hits+"/"+b.total+" | "+(100*b.hitRate).toFixed(1)+"% | $"+b.costPerDraw.toFixed(2)+" | Premio $"+b.grossPrize.toFixed(2)+" | Neto $"+b.netProfit.toFixed(2)+" | ROI "+(100*b.roi).toFixed(1)+"% |")),
    "","## Mejores carteras mixtas por presupuesto","| Presupuesto tickets/sorteo | Distribución T4/T3/T2 | Premio bruto | Gasto | Neto | ROI | Diferencia vs azar |",
    ...evaluation.bestMixedAllocations.flatMap((group:any[])=>group.map((x:any)=>"| "+x.totalTicketsPerDraw+" | "+x.allocation.T4+"/"+x.allocation.T3+"/"+x.allocation.T2+" | $"+x.grossPrize+" | $"+x.cost+" | $"+x.netProfit+" | "+(100*x.roi).toFixed(1)+"% | $"+x.excessVsRandom.toFixed(2)+" |")),
    "","## Acierto marginal vs conjunto","| Modalidad | Posiciones | Producto marginal Top 5 | Cobertura conjunta Top 5 combinaciones |","|---|---|---:|---:|",
    ...results.map((r:any)=>"| "+r.id+" | "+r.positions.join(", ")+" | "+(100*r.independenceProduct).toFixed(2)+"% | "+(100*r.observedJointTop5Rate).toFixed(2)+"% |"),
    "","## Estabilidad por bloques de 30","| Modalidad | Tickets | Bloques (aciertos/30) |","|---|---:|---|",
    ...results.flatMap((r:any)=>r.budgetResults.map((b:any)=>"| "+r.id+" | "+b.ticketsPerDraw+" | "+b.folds.map((f:any)=>f.hits+"/"+f.n).join(" · ")+" |")),
    "","**Límite financiero:** esta corrida no declara rentabilidad ni aplica premios. Primero se debe confirmar el reglamento oficial de cada modalidad terminal, el importe neto por acierto y si los premios se acumulan o son excluyentes. Cada modalidad se evalúa como cartera separada; el gasto no se mezcla entre T2, T3 y T4."].join("\n");
  if(process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY,lines+"\n");
  console.log(JSON.stringify(report,null,2));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
