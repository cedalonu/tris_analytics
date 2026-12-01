#!/usr/bin/env tsx
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, basename } from "node:path";
import { createHash } from "node:crypto";
import { importTrisCsv } from "../src/research/data-adapter";
import { transformPreviousDrawV1 } from "../src/research/previous-draw-transform-v1";

const [file] = process.argv.slice(2);
if (!file) {
  console.error("Usage: npm run research:previous-draw-transform -- <Tris.csv>");
  process.exit(2);
}
const csv = await readFile(resolve(file), "utf8");
const parsed = importTrisCsv(csv);
if (parsed.validation.errors.length) throw new Error(parsed.validation.errors.slice(0, 20).join("\n"));
if (parsed.validation.warnings.some(x => x.startsWith("draw gap "))) throw new Error("CSV draw gaps; sequential evaluation blocked.");
const draws = parsed.validation.valid;
if (draws.length < 2) throw new Error("At least two consecutive official draws are required.");

const rows = draws.slice(1).map((actual, i) => {
  const previous = draws[i];
  const predicted = transformPreviousDrawV1(previous.digits);
  const hitsByPosition = predicted.map((digit, p) => digit === actual.digits[p]);
  return {
    previousDrawId: previous.drawId,
    targetDrawId: actual.drawId,
    previousDigits: previous.digits,
    predictedDigits: predicted,
    actualDigits: actual.digits,
    hits: hitsByPosition.filter(Boolean).length,
    hitsByPosition
  };
});
const distribution = Array.from({ length: 6 }, (_, hits) => rows.filter(r => r.hits === hits).length);
const positionHits = Array.from({ length: 5 }, (_, p) => rows.filter(r => r.hitsByPosition[p]).length);
const transitions = rows.length;
const totalHits = positionHits.reduce((a, b) => a + b, 0);
const first = rows[0], last = rows.at(-1)!;
const report = {
  method: "previous-draw-plus-one-modulo-10-v1",
  generatedAt: new Date().toISOString(),
  source: basename(resolve(file)),
  sourceSha256: createHash("sha256").update(csv).digest("hex"),
  drawRange: { first: draws[0].drawId, second: draws[1].drawId, last: draws.at(-1)!.drawId },
  transitionRange: { firstTarget: first.targetDrawId, lastTarget: last.targetDrawId },
  transitions,
  formula: "predicted[position] = (previous[position] + 1) % 10",
  firstTransition: first,
  lastTransition: last,
  positionHits,
  positionHitRates: positionHits.map(n => n / transitions),
  totalPositionHits: totalHits,
  meanHitsPerDraw: totalHits / transitions,
  hitDistribution: distribution,
  exactFiveCount: distribution[5],
  randomReference: {
    perPositionHitProbability: 0.1,
    expectedMeanHitsPerDraw: 0.5,
    expectedExactFiveRate: 0.00001,
    note: "Reference under independent uniform digits; descriptive benchmark, not a fitted null test."
  },
  rows
};
const out = resolve("reports/previous-draw-transform-v1");
await mkdir(out, { recursive: true });
await writeFile(resolve(out, "latest.json"), JSON.stringify(report, null, 2) + "\n");
const csvRows = [
  "previousDrawId,targetDrawId,previousDigits,predictedDigits,actualDigits,hits,hitsByPosition",
  ...rows.map(r => [r.previousDrawId, r.targetDrawId, r.previousDigits.join(""), r.predictedDigits.join(""), r.actualDigits.join(""), r.hits, r.hitsByPosition.map(x => x ? 1 : 0).join("")].join(","))
];
await writeFile(resolve(out, "predictions.csv"), csvRows.join("\n") + "\n");
const md = [
  "# TRIS — Transformación del sorteo anterior V1",
  "",
  "- Método: sumar 1 a cada posición, módulo 10.",
  "- Fórmula: `predicción[p] = (dígito_anterior[p] + 1) mod 10`.",
  "- Histórico: " + report.drawRange.first + "–" + report.drawRange.last,
  "- Transiciones evaluadas: " + transitions,
  "- Primer objetivo evaluado: " + first.targetDrawId,
  "- Último objetivo evaluado: " + last.targetDrawId,
  "- Aciertos posicionales: " + totalHits + "/" + (transitions * 5) + " (" + (100 * totalHits / (transitions * 5)).toFixed(3) + "%)",
  "- Promedio de aciertos por sorteo: " + (totalHits / transitions).toFixed(4) + "/5",
  "- Distribución de sorteos con 0..5 aciertos: " + distribution.join(", "),
  "- Coincidencias exactas de cinco dígitos: " + distribution[5],
  "",
  "## Primera transformación",
  "",
  "| Campo | Valor |",
  "|---|---|",
  "| Sorteo anterior | " + first.previousDrawId + " · " + first.previousDigits.join("") + " |",
  "| Propuesta para el siguiente | " + first.predictedDigits.join("") + " |",
  "| Resultado oficial | " + first.actualDigits.join("") + " |",
  "| Aciertos posicionales | " + first.hits + "/5 |",
  "",
  "## Resultados por posición",
  "",
  "| Posición | Aciertos | Tasa |",
  "|---|---:|---:|",
  ...positionHits.map((n, p) => "| R" + (p + 1) + " | " + n + " | " + (100 * n / transitions).toFixed(3) + "% |"),
  "",
  "## Referencia",
  "",
  "Bajo dígitos independientes y uniformes, la referencia es 0.5 aciertos posicionales por sorteo. Esta transformación es una línea base deliberadamente simple; no se ajustó a los resultados y no se presenta como predictor eficaz.",
  "",
  "## Limitación del histórico",
  "",
  "El CSV disponible comienza en el concurso " + draws[0].drawId + ". Por ello, no contiene el sorteo histórico número 1 ni permite reconstruir literalmente el sorteo 2 de toda la serie original. La primera transición que sí puede evaluarse es " + first.previousDrawId + " → " + first.targetDrawId + ".",
  "",
  "El CSV detallado de predicciones conserva una fila por transición y no utiliza el resultado objetivo para generar la propuesta."
];
await writeFile(resolve(out, "latest.md"), md.join("\n") + "\n");
console.log(JSON.stringify({ out, transitions, firstTransition: first, positionHits, totalHits, distribution, exactFive: distribution[5] }, null, 2));
