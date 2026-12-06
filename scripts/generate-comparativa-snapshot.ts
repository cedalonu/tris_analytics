import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseTrisCSV } from '../src/tris-csv';
import {
  getComparativaDraws,
  getComparativaHistoryKey,
  getComparativaRows,
} from '../src/App';

const sourcePath = resolve('data/canonical/Tris.csv');
const outputPath = resolve('public/data/comparativa/latest.json');
const csv = await readFile(sourcePath, 'utf8');
const allDraws = parseTrisCSV(csv);
const draws = getComparativaDraws(allDraws);
const rows = await getComparativaRows(draws, allDraws);

if (!rows.length || rows.some(row => !Array.isArray(row.hits) || row.hits.length !== draws.length)) {
  throw new Error('La matriz Comparativa generada está incompleta; se cancela la publicación.');
}

const snapshot = {
  schemaVersion: 1,
  latestDraw: allDraws[allDraws.length - 1].num,
  historyKey: getComparativaHistoryKey(allDraws),
  draws,
  generatedAt: new Date().toISOString(),
  rows,
};
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, JSON.stringify(snapshot), 'utf8');
console.log(`Comparativa congelada: corte #${snapshot.latestDraw}, ${rows.length} filas, ${draws.length} columnas.`);
