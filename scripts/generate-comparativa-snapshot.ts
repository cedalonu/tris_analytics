import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createServer } from 'vite';
import { parseTrisCSV } from '../src/tris-csv';
import { geminiProbabilities } from '../src/geminiCore';

type GeminiGroups = Record<number, number[][]>;
type FrozenGeminiEntry = { drawNum: number; cacheKey: string; groups: GeminiGroups };

function cacheKey(history: { num: number; digits: number[] }[], drawNum: number): string {
  let hash = 2166136261;
  for (const draw of history) {
    hash ^= draw.num; hash = Math.imul(hash, 16777619);
    for (const digit of draw.digits) { hash ^= digit; hash = Math.imul(hash, 16777619); }
  }
  return `${drawNum}:${history.length}:${(hash >>> 0).toString(16)}`;
}
function groupsByPosition(ranking: { pos: number; digit: number; prob: number }[], k: number): number[][] {
  return Array.from({ length: 5 }, (_, pos) => ranking.filter(item => item.pos === pos).slice(0, k).map(item => item.digit));
}
function isValidGroups(groups: any): groups is GeminiGroups {
  return !!groups && [1, 2, 3].every(k => Array.isArray(groups[k]) && groups[k].length === 5
    && groups[k].every((group: any) => Array.isArray(group) && group.length === k
      && group.every((digit: any) => Number.isInteger(digit) && digit >= 0 && digit <= 9)));
}

const sourcePath = resolve('data/canonical/Tris.csv');
const frozenPath = resolve('data/frozen/gemini.json');
const publicGeminiPath = resolve('public/data/gemini/latest.json');
const comparativaPath = resolve('public/data/comparativa/latest.json');
const allDraws = parseTrisCSV(await readFile(sourcePath, 'utf8'));
if (allDraws.length < 27) throw new Error('Histórico insuficiente para generar el snapshot Gemini.');
const latest = allDraws[allDraws.length - 1];

// Reconstruct the last 30 historical targets using only draws strictly before
// each target. Then retain the next prospective target. This is a one-time
// backfill: matching frozen keys are reused on every subsequent deployment.
const historicalTargets = allDraws.slice(-30).map(draw => draw.num);
const targetDraws = [...historicalTargets, latest.num + 1];

let frozenEntries: FrozenGeminiEntry[] = [];
try {
  const parsed = JSON.parse(await readFile(frozenPath, 'utf8'));
  if (parsed?.schemaVersion === 1 && Array.isArray(parsed.entries)) {
    frozenEntries = parsed.entries.filter((entry: any) => Number.isInteger(entry.drawNum)
      && typeof entry.cacheKey === 'string' && isValidGroups(entry.groups));
  }
} catch { /* primera generación: iniciar archivo congelado */ }

for (let index = 0; index < targetDraws.length; index++) {
  const drawNum = targetDraws[index];
  const targetIdx = allDraws.findIndex(draw => draw.num === drawNum);
  const history = targetIdx >= 0 ? allDraws.slice(0, targetIdx) : allDraws;
  if (history.length < 26) throw new Error(`Historial insuficiente antes del objetivo #${drawNum}.`);
  const key = cacheKey(history, drawNum);
  const existing = frozenEntries.find(entry => entry.drawNum === drawNum && entry.cacheKey === key);
  if (existing) {
    console.log(`Gemini congelado ${index + 1}/${targetDraws.length}: #${drawNum} reutilizado.`);
    continue;
  }

  console.log(`Gemini congelado ${index + 1}/${targetDraws.length}: calculando #${drawNum} con ${history.length} sorteos previos.`);
  const probs = geminiProbabilities(history.map(draw => draw.digits), 100);
  const ranking = probs.map((prob, column) => ({ pos: Math.floor(column / 10), digit: column % 10, prob }))
    .sort((a, b) => b.prob - a.prob);
  const groups: GeminiGroups = {
    1: groupsByPosition(ranking, 1),
    2: groupsByPosition(ranking, 2),
    3: groupsByPosition(ranking, 3),
  };
  frozenEntries = [
    ...frozenEntries.filter(entry => entry.drawNum !== drawNum),
    { drawNum, cacheKey: key, groups },
  ].sort((a, b) => a.drawNum - b.drawNum).slice(-40);
  // Persist after every target. If a runner is interrupted, the next run
  // resumes from the first missing target without repeating completed work.
  const partial = { schemaVersion: 1, latestDraw: latest.num, entries: frozenEntries, updatedAt: new Date().toISOString() };
  await mkdir(dirname(frozenPath), { recursive: true });
  await writeFile(frozenPath, JSON.stringify(partial), 'utf8');
}

const frozenDocument = {
  schemaVersion: 1,
  latestDraw: latest.num,
  entries: frozenEntries,
  updatedAt: new Date().toISOString(),
};
await mkdir(dirname(frozenPath), { recursive: true });
await mkdir(dirname(publicGeminiPath), { recursive: true });
await writeFile(frozenPath, JSON.stringify(frozenDocument), 'utf8');
await writeFile(publicGeminiPath, JSON.stringify(frozenDocument), 'utf8');

const requiredDraws = targetDraws;
const missingDraws = requiredDraws.filter(drawNum => {
  const targetIdx = allDraws.findIndex(draw => draw.num === drawNum);
  const history = targetIdx >= 0 ? allDraws.slice(0, targetIdx) : allDraws;
  const key = cacheKey(history, drawNum);
  return !frozenEntries.some(entry => entry.drawNum === drawNum && entry.cacheKey === key);
});
if (missingDraws.length) throw new Error(`Gemini incompleto; faltan objetivos: ${missingDraws.join(', ')}.`);

const vite = await createServer({
  configFile: resolve('vite.config.ts'),
  server: { middlewareMode: true },
  appType: 'custom',
});
try {
  const app = await vite.ssrLoadModule('/src/App.tsx');
  // Hidratar el snapshot Gemini en el mismo módulo que calcula Comparativa.
  // En SSR no existe el fetch/localStorage del navegador; sin este paso las filas
  // Gemini se publican con -1 aunque data/frozen/gemini.json esté completo.
  app.hydrateGeminiSnapshotForComparativa(frozenEntries);
  const draws = app.getComparativaDraws(allDraws);
  const rows = await app.getComparativaRows(draws, allDraws);
  // Congelar la predicción específica de cada celda Opt. (fila origen × sorteo destino).
  // Es el detalle que debe mostrar el popout; optNums solo es la predicción de referencia de la fila.
  const optRows = rows.filter((row: any) => row.family === 'opt1' || row.family === 'opt2');
  for (let index = 0; index < optRows.length; index++) {
    const row = optRows[index];
    const rowDrawNum = draws[row.optIdx];
    const targetSize = row.family === 'opt1' ? 3 : 4;
    row.predictionDetails = {};
    for (const targetDrawNum of draws) {
      row.predictionDetails[String(targetDrawNum)] = app.getComparativaOptCandidates(allDraws, rowDrawNum, targetSize, targetDrawNum);
    }

    // Fuente única de verdad: los aciertos de cada celda se derivan de los
    // mismos candidatos congelados que consumirá el popout. No conservar
    // COMPARATIVA_OPT_MATRIX/OPT14_MATRIX cuando puedan representar otra
    // versión de la predicción.
    row.hits = draws.map((targetDrawNum: number) => {
      const target = allDraws.find((draw: any) => draw.num === targetDrawNum);
      const groups = row.predictionDetails[String(targetDrawNum)];
      if (!target) return -1;
      if (!Array.isArray(groups) || groups.length !== 5 ||
          groups.some((group: any) => !Array.isArray(group) || group.length === 0)) {
        throw new Error(`Detalle Opt incompleto: ${row.label}, sorteo #${targetDrawNum}.`);
      }
      return groups.reduce((count: number, group: number[], pos: number) =>
        count + (group.includes(target.digits[pos]) ? 1 : 0), 0);
    });
    console.log(`Detalle Opt congelado y puntuado ${index + 1}/${optRows.length}: ${row.label} (${draws.length} sorteos).`);
  }
  // Congelar también los candidatos de los 14 pools y 7 tamaños.
  // El contador y el popout se calculan desde estos mismos grupos, no desde
  // dos ejecuciones independientes de la caché del navegador.
  const poolRows = rows.filter((row: any) => row.family === 'pools');
  const poolPredictionCache = new Map<string, number[][]>();
  for (let index = 0; index < poolRows.length; index++) {
    const row = poolRows[index];
    const match = /^pool(\d+)#(\d+)$/.exec(row.label);
    if (!match) throw new Error(`Nombre de pool inválido en Comparativa: ${row.label}`);
    const poolId = app.COMPARATIVA_POOLS[Number(match[1]) - 1];
    const poolSize = Number(match[2]);
    if (!poolId || !Number.isInteger(poolSize) || poolSize < 1) {
      throw new Error(`Pool o tamaño inválido: ${row.label}`);
    }
    row.predictionDetails = {};
    row.hits = draws.map((targetDrawNum: number) => {
      const cacheKey = `${targetDrawNum}:${poolSize}:${poolId}`;
      let allPositionPredictions = poolPredictionCache.get(cacheKey);
      if (!allPositionPredictions) {
        allPositionPredictions = app.getPoolsForDrawAllPos(allDraws, targetDrawNum, poolSize)
          .map((result: any) => {
            const group = result[poolId];
            if (!Array.isArray(group) || group.length < poolSize) {
              throw new Error(`Pool incompleto: ${row.label}, sorteo #${targetDrawNum}; se requieren ${poolSize} candidatos por posición.`);
            }
            const selected = group.slice(0, poolSize);
            if (selected.length !== poolSize || selected.some((digit: any) => !Number.isInteger(digit) || digit < 0 || digit > 9)) {
              throw new Error(`Candidatos inválidos: ${row.label}, sorteo #${targetDrawNum}.`);
            }
            return selected;
          });
        if (allPositionPredictions.length !== 5) {
          throw new Error(`Se esperaban cinco posiciones para ${row.label}, sorteo #${targetDrawNum}.`);
        }
        poolPredictionCache.set(cacheKey, allPositionPredictions);
      }
      row.predictionDetails[String(targetDrawNum)] = allPositionPredictions.map((group: number[]) => [...group]);
      const target = allDraws.find((draw: any) => draw.num === targetDrawNum);
      if (!target) return 0;
      return allPositionPredictions.reduce((count: number, group: number[], pos: number) =>
        count + (group.includes(target.digits[pos]) ? 1 : 0), 0);
    });
    console.log(`Pool congelado y puntuado ${index + 1}/${poolRows.length}: ${row.label} (${draws.length} sorteos).`);
  }

  if (!rows.length || rows.some((row: any) => !Array.isArray(row.hits) || row.hits.length !== draws.length)) {
    throw new Error('La matriz Comparativa generada está incompleta; se cancela la publicación.');
  }
  if (poolRows.length !== app.COMPARATIVA_POOLS.length * app.COMPARATIVA_POOL_SIZES.length ||
      poolRows.some((row: any) => !row.predictionDetails ||
        draws.some((drawNum: number) => !Array.isArray(row.predictionDetails[String(drawNum)]) ||
          row.predictionDetails[String(drawNum)].length !== 5 ||
          row.predictionDetails[String(drawNum)].some((group: any) => !Array.isArray(group) || group.length !== Number(row.label.split('#')[1]))))) {
    throw new Error('Snapshot de pools incompleto: se cancela la publicación para proteger la veracidad de la Comparativa.');
  }

  // Auditoría de integridad: volver a derivar cada contador desde los mismos
  // candidatos congelados que leerá el popout. Cualquier diferencia bloquea
  // la publicación en lugar de presentar una Comparativa engañosa.
  for (const row of poolRows) {
    const poolSize = Number(row.label.split('#')[1]);
    for (let column = 0; column < draws.length; column++) {
      const target = allDraws.find((draw: any) => draw.num === draws[column]);
      const groups = row.predictionDetails[String(draws[column])];
      const expectedHits = target
        ? groups.reduce((count: number, group: number[], pos: number) =>
            count + (group.includes(target.digits[pos]) ? 1 : 0), 0)
        : 0;
      if (row.hits[column] !== expectedHits) {
        throw new Error(`Aciertos no coinciden con candidatos congelados: ${row.label}, sorteo #${draws[column]} (celda=${row.hits[column]}, esperado=${expectedHits}, poolSize=${poolSize}).`);
      }
    }
  }
  const snapshot = {
    schemaVersion: 1,
    latestDraw: latest.num,
    historyKey: app.getComparativaHistoryKey(allDraws),
    draws,
    generatedAt: new Date().toISOString(),
    rows,
  };
  await mkdir(dirname(comparativaPath), { recursive: true });
  await writeFile(comparativaPath, JSON.stringify(snapshot), 'utf8');
  console.log(`Comparativa congelada: corte #${snapshot.latestDraw}, ${rows.length} filas, ${draws.length} columnas.`);
  console.log(`Gemini congelado: ${frozenEntries.length} objetivos; ventana validada de ${requiredDraws.length} objetivos (#${requiredDraws[0]}–#${requiredDraws[requiredDraws.length - 1]}).`);
} finally {
  await vite.close();
}
