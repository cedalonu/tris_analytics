import { RandomForestClassifier } from 'ml-random-forest';

const WINDOWS = [5, 10, 20];

/**
 * Build only the rows used by the walk-forward model (the last 300 training
 * examples). The previous implementation materialized feature vectors for
 * the entire 26k+ history and repeatedly scanned backwards for every
 * position/digit. Prefix state below is equivalent, but O(N * 50), and keeps
 * the model inputs and training window unchanged.
 */
function buildTrainingMatrices(digits: number[][]): { X: number[][]; y: number[][] } {
  const N = digits.length;
  const y = digits.map(ds => {
    const row = new Array(50).fill(0);
    ds.forEach((digit, pos) => { row[pos * 10 + digit] = 1; });
    return row;
  });

  const start = Math.max(25, N - 300);
  const lastSeen = new Array(50).fill(-1);
  const X: number[][] = [];

  for (let t = 0; t < N; t++) {
    if (t >= start) {
      const features: number[] = [];
      for (let c = 0; c < 50; c++) {
        const last = lastSeen[c];
        features.push(last >= 0 ? t - 1 - last : t);
      }
      for (const window of WINDOWS) {
        for (let c = 0; c < 50; c++) {
          let sum = 0;
          for (let i = t - window; i < t; i++) sum += y[i][c];
          features.push(sum / window);
        }
      }
      X.push(features);
    }
    for (let c = 0; c < 50; c++) if (y[t][c] === 1) lastSeen[c] = t;
  }
  return { X, y };
}

function futureFeatures(y: number[][]): number[] {
  const N = y.length;
  const features: number[] = [];
  const lastSeen = new Array(50).fill(-1);
  for (let i = 0; i < N; i++) {
    for (let c = 0; c < 50; c++) if (y[i][c] === 1) lastSeen[c] = i;
  }
  for (let c = 0; c < 50; c++) {
    const last = lastSeen[c];
    features.push(last >= 0 ? N - 1 - last : N);
  }
  for (const window of WINDOWS) {
    for (let c = 0; c < 50; c++) {
      let sum = 0;
      for (let i = N - window; i < N; i++) sum += y[i][c];
      features.push(sum / window);
    }
  }
  return features;
}

export function geminiProbabilities(digits: number[][], nEstimators = 100): number[] {
  if (digits.length < 26 || digits.some(row => !Array.isArray(row) || row.length !== 5 || row.some(n => !Number.isInteger(n) || n < 0 || n > 9))) {
    throw new Error('Historial TRIS inválido o insuficiente para Gemini.');
  }
  const { X, y } = buildTrainingMatrices(digits);
  const future = futureFeatures(y);
  const start = Math.max(25, y.length - 300);
  const probabilities: number[] = [];
  for (let c = 0; c < 50; c++) {
    const ytrain = X.map((_, i) => y[start + i][c]);
    const model = new RandomForestClassifier({
      nEstimators, maxFeatures: 14, replacement: true, useSampleBagging: true,
      seed: 42, noOOB: true, treeOptions: { maxDepth: 5 },
    } as any);
    model.train(X, ytrain);
    const raw = (model as any).predictProbability([future], 1);
    const probability = Number(Array.isArray(raw) || ArrayBuffer.isView(raw) ? raw[0] : raw);
    if (!Number.isFinite(probability)) throw new Error(`Gemini produjo una probabilidad inválida para columna ${c}.`);
    probabilities.push(probability);
  }
  return probabilities;
}
