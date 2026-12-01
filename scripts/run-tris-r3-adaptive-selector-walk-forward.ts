import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { importTrisCsv } from "../src/research/data-adapter";
import { buildR3MotorRankings } from "../src/research/r3-motor-generator";
import { selectR3MotorByRecentPerformance, type R3MotorObservation, type R3MotorWindow } from "../src/research/r3-motor-selector";
import { buildAdaptiveSelection } from "../src/research/adaptive-selection-engine";
import type { Digit } from "../src/research-core";

const input = process.argv[2] ?? "data/canonical/Tris.csv";
const raw = fs.readFileSync(input, "utf8");
const imported = importTrisCsv(raw);
if (imported.validation.errors.length) throw new Error("CSV inválido: " + imported.validation.errors.join("; "));
const all = [...imported.validation.valid].sort((a, b) => a.drawId - b.drawId);
const EXCLUDED_FROM_DRAW_ID = 31825;
const draws = all.filter(draw => draw.drawId < EXCLUDED_FROM_DRAW_ID);
if (!draws.length || draws.at(-1)!.drawId !== EXCLUDED_FROM_DRAW_ID - 1) {
  throw new Error("No se encontró intacto el límite anterior al holdout: 31825.");
}
for (let i = 1; i < draws.length; i++) {
  if (draws[i].drawId !== draws[i - 1].drawId + 1) {
    throw new Error("Hueco cronológico: " + draws[i - 1].drawId + " → " + draws[i].drawId);
  }
}

const MIN_TRAIN = 500;
const LOOKBACK = 200;
const MIN_SELECTOR_SAMPLES = 50;
const WINDOWS: R3MotorWindow[] = [20, 50, 100, 200, 500];
const MOTORS = ["M0", "M1", "M2", "M3"] as const;
type Metric = { hits: number; targets: number; wins: number; losses: number; ties: number; blocks: number[]; blockTargets: number[] };
const metric = (): Metric => ({ hits: 0, targets: 0, wins: 0, losses: 0, ties: 0, blocks: [0,0,0,0,0], blockTargets: [0,0,0,0,0] });
const methods = {
  v3: metric(),
  m0w20: metric(),
  adaptive: metric(),
};
const selectedCounts = new Map<string, number>();
let fallbackCount = 0;
const observations: R3MotorObservation[] = [];
const pct = (hits: number, targets: number) => targets ? hits / targets * 100 : 0;

for (let i = MIN_TRAIN; i < draws.length; i++) {
  const prior = draws.slice(0, i).map(draw => draw.digits[2] as Digit);
  const actual = draws[i].digits[2] as Digit;
  const block = Math.min(4, Math.floor((i - MIN_TRAIN) * 5 / Math.max(1, draws.length - MIN_TRAIN)));

  // Select only from completed target outcomes strictly before the current draw.
  const selected = selectR3MotorByRecentPerformance(observations, {
    lookback: LOOKBACK,
    minSamples: MIN_SELECTOR_SAMPLES,
  });
  if (selected.fallback) fallbackCount++;
  const selectedKey = selected.motor + "-w" + selected.window;
  selectedCounts.set(selectedKey, (selectedCounts.get(selectedKey) ?? 0) + 1);

  const baseline = buildAdaptiveSelection(prior, 2, 3, [5]);
  const consensus = baseline.proposals.find(proposal => proposal.kind === "pool-consensus")?.ranking.map(row => row.digit)
    ?? [0,1,2,3,4,5,6,7,8,9] as Digit[];
  const equilibrium = baseline.proposals.find(proposal => proposal.kind === "equilibrium")?.ranking.map(row => row.digit)
    ?? [0,1,2,3,4,5,6,7,8,9] as Digit[];
  const baselineScores = Array(10).fill(0);
  for (const ranking of [consensus, equilibrium]) {
    ranking.forEach((digit, index) => { baselineScores[digit] += 10 - index; });
  }
  const v3Digits = [...Array(10).keys()].sort((a, b) => baselineScores[b] - baselineScores[a] || a - b).slice(0, 5);
  const v3Hit = v3Digits.includes(actual);

  const rankingsByWindow = new Map<R3MotorWindow, ReturnType<typeof buildR3MotorRankings>>();
  for (const window of WINDOWS) rankingsByWindow.set(window, buildR3MotorRankings(prior, window));
  const fixedDigits = rankingsByWindow.get(20)!.M0.slice(0, 5);
  const fixedHit = fixedDigits.includes(actual);
  const selectedDigits = rankingsByWindow.get(selected.window)![selected.motor].slice(0, 5);
  const selectedHit = selectedDigits.includes(actual);

  const record = (target: Metric, hit: boolean, referenceHit?: boolean) => {
    target.targets++;
    if (hit) { target.hits++; target.blocks[block]++; }
    target.blockTargets[block]++;
    if (referenceHit !== undefined) {
      if (hit && !referenceHit) target.wins++;
      else if (!hit && referenceHit) target.losses++;
      else target.ties++;
    }
  };
  record(methods.v3, v3Hit);
  record(methods.m0w20, fixedHit, v3Hit);
  record(methods.adaptive, selectedHit, v3Hit);

  // Reveal this target's outcome to all 20 candidates only after the selector's choice.
  for (const window of WINDOWS) {
    const rankings = rankingsByWindow.get(window)!;
    for (const motor of MOTORS) {
      observations.push({
        drawId: draws[i].drawId,
        motor,
        window,
        hit: rankings[motor].slice(0, 5).includes(actual),
      });
    }
  }
  // Keep enough history for the rolling selector and cap memory deterministically.
  const earliest = draws[Math.max(MIN_TRAIN, i - LOOKBACK + 1)].drawId;
  while (observations.length && observations[0].drawId < earliest) observations.shift();
}

const n = methods.v3.targets;
const summary = Object.fromEntries(Object.entries(methods).map(([name, value]) => [name, {
  hits: value.hits, targets: value.targets, cp5: pct(value.hits, value.targets),
  blockCp5: value.blocks.map((hits, index) => pct(hits, value.blockTargets[index])),
  ...(name === "v3" ? {} : {
    pairedWins: value.wins, pairedLosses: value.losses, pairedTies: value.ties,
    netPaired: value.wins - value.losses,
  }),
}]));
const output = {
  protocol: "R3 adaptive motor selector walk-forward v1 · exploratory development only",
  sourceSha256: createHash("sha256").update(raw).digest("hex"),
  dataset: {
    allDraws: all.length, developmentDraws: draws.length,
    firstDraw: draws[0].drawId, lastDraw: draws.at(-1)!.drawId,
    excludedFromDrawId: EXCLUDED_FROM_DRAW_ID,
    excludedDraws: all.length - draws.length,
  },
  evaluation: {
    minTrain: MIN_TRAIN, firstTarget: draws[MIN_TRAIN].drawId,
    lastTarget: draws.at(-1)!.drawId, targets: n,
    selectorLookback: LOOKBACK, selectorMinSamples: MIN_SELECTOR_SAMPLES,
    selectionUsesOnlyEarlierCompletedTargets: true,
    targetOutcomeAddedAfterSelection: true,
  },
  results: summary,
  selector: {
    fallbackCount,
    fallbackRate: pct(fallbackCount, n),
    selectedConfigurationCounts: Object.fromEntries([...selectedCounts].sort((a,b) => a[0].localeCompare(b[0]))),
  },
  warnings: [
    "Strict chronological walk-forward: each selection uses only earlier completed targets; current target outcome is appended after selection.",
    "The previous exposed holdout beginning at draw 31825 is excluded completely.",
    "This development interval was used in earlier R3 exploration; results are not an independent holdout and are hypothesis-generating only.",
    "CP@5 is historical coverage, not a calibrated probability or guarantee.",
    "No method is promoted by this report. V3 remains the principal reference pending a genuinely new untouched sample.",
  ],
};
const outDir = "reports/r3-adaptive-selector";
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "latest.json"), JSON.stringify(output, null, 2) + "\n");
const md = [
  "# R3 · Selector adaptativo walk-forward",
  "",
  "## Protocolo",
  "",
  `CSV SHA-256: ${output.sourceSha256}`,
  `Objetivos: ${n}; concursos ${draws[MIN_TRAIN].drawId}–${draws.at(-1)!.drawId}; entrenamiento inicial: ${MIN_TRAIN}.`,
  `Selector: últimos ${LOOKBACK} objetivos completados; mínimo ${MIN_SELECTOR_SAMPLES} muestras por configuración.`,
  "La selección se realiza antes de revelar el resultado objetivo. Después se actualizan las 20 configuraciones.",
  `Se excluye todo concurso desde ${EXCLUDED_FROM_DRAW_ID}, inicio del holdout previo ya expuesto.`,
  "",
  "## Resultados",
  "",
  "| Método | Aciertos | CP@5 | Bloques CP@5 | W/L/T vs V3 |",
  "|---|---:|---:|---|---:|",
  ...Object.entries(summary).map(([name, value]: [string, any]) =>
    `| ${name} | ${value.hits}/${value.targets} | ${value.cp5.toFixed(2)}% | ${value.blockCp5.map((x:number)=>x.toFixed(2)+"%").join(" / ")} | ${name === "v3" ? "—" : value.pairedWins+"/"+value.pairedLosses+"/"+value.pairedTies} |`
  ),
  "",
  "## Configuraciones elegidas por el selector",
  "",
  `Fallback M0/20: ${fallbackCount}/${n} (${pct(fallbackCount,n).toFixed(2)}%).`,
  "| Configuración | Objetivos elegida |",
  "|---|---:|",
  ...[...selectedCounts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([key,count])=>`| ${key} | ${count} |`),
  "",
  "## Límites",
  "",
  ...output.warnings.map(warning => "- " + warning),
].join("\n");
fs.writeFileSync(path.join(outDir, "latest.md"), md + "\n");
console.log(JSON.stringify(output, null, 2));
