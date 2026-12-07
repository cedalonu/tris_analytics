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
const targetDraw = latest.num + 1;
const targetHistory = allDraws;
const targetKey = cacheKey(targetHistory, targetDraw);

let frozenEntries: FrozenGeminiEntry[] = [];
try {
  const parsed = JSON.parse(await readFile(frozenPath, 'utf8'));
  if (parsed?.schemaVersion === 1 && Array.isArray(parsed.entries)) {
    frozenEntries = parsed.entries.filter((entry: any) => Number.isInteger(entry.drawNum)
      && typeof entry.cacheKey === 'string' && isValidGroups(entry.groups));
  }
} catch { /* primera generación: iniciar archivo congelado */ }

let targetEntry = frozenEntries.find(entry => entry.drawNum === targetDraw && entry.cacheKey === targetKey);
if (!targetEntry) {
  console.log(`Gemini: congelando por primera vez el objetivo #${targetDraw} (historial #${latest.num}).`);
  const probs = geminiProbabilities(targetHistory.map(draw => draw.digits), 100);
  const ranking = probs.map((prob, index) => ({ pos: Math.floor(index / 10), digit: index % 10, prob }))
    .sort((a, b) => b.prob - a.prob);
  targetEntry = {
    drawNum: targetDraw,
    cacheKey: targetKey,
    groups: { 1: groupsByPosition(ranking, 1), 2: groupsByPosition(ranking, 2), 3: groupsByPosition(ranking, 3) },
  };
  frozenEntries = [...frozenEntries.filter(entry => entry.drawNum !== targetDraw), targetEntry]
    .sort((a, b) => a.drawNum - b.drawNum).slice(-40);
} else {
  console.log(`Gemini: se reutiliza la predicción congelada del objetivo #${targetDraw}; no se reentrena.`);
}

const frozenDocument = { schemaVersion: 1, latestDraw: latest.num, entries: frozenEntries, updatedAt: new Date().toISOString() };
await mkdir(dirname(frozenPath), { recursive: true });
await mkdir(dirname(publicGeminiPath), { recursive: true });
await writeFile(frozenPath, JSON.stringify(frozenDocument), 'utf8');
await writeFile(publicGeminiPath, JSON.stringify(frozenDocument), 'utf8');

const vite = await createServer({
  configFile: resolve('vite.config.ts'),
  server: { middlewareMode: true },
  appType: 'custom',
});
try {
  const app = await vite.ssrLoadModule('/src/App.tsx');
  const draws = app.getComparativaDraws(allDraws);
  const rows = await app.getComparativaRows(draws, allDraws);
  if (!rows.length || rows.some((row: any) => !Array.isArray(row.hits) || row.hits.length !== draws.length)) {
    throw new Error('La matriz Comparativa generada está incompleta; se cancela la publicación.');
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
  console.log(`Gemini congelado: objetivo #${targetDraw}, ${frozenEntries.length} objetivos conservados.`);
} finally {
  await vite.close();
}
