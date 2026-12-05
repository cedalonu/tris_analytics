// Web Worker (Tris): ejecuta RandomForest Gemini fuera del hilo principal de la interfaz.
// Mantiene el modelo validado: 50 clasificadores binarios, 200 features,
// ventanas 5/10/20, entrenamiento máximo de 300 sorteos, seed 42.
import { RandomForestClassifier } from 'ml-random-forest';

const WINDOWS = [5, 10, 20];

function buildMatrices(digits: number[][]): { X: number[][]; y: number[][] } {
    const N = digits.length;
    const y: number[][] = digits.map(ds => {
        const row = new Array(50).fill(0);
        ds.forEach((dig, pos) => { row[pos * 10 + dig] = 1; });
        return row;
    });
    const X: number[][] = [];
    for (let t = 0; t < N; t++) {
        if (t < 25) { X.push(new Array(200).fill(0)); continue; }
        const feats: number[] = [];
        for (let c = 0; c < 50; c++) {
            let last = -1;
            for (let i = t - 1; i >= 0; i--) {
                if (y[i][c] === 1) { last = i; break; }
            }
            feats.push(last >= 0 ? (t - 1 - last) : t);
        }
        for (const w of WINDOWS) {
            for (let c = 0; c < 50; c++) {
                let sm = 0;
                for (let i = t - w; i < t; i++) sm += y[i][c];
                feats.push(sm / w);
            }
        }
        X.push(feats);
    }
    return { X, y };
}

function futureFeatures(y: number[][]): number[] {
    const N = y.length;
    const feats: number[] = [];
    for (let c = 0; c < 50; c++) {
        let last = -1;
        for (let i = N - 1; i >= 0; i--) {
            if (y[i][c] === 1) { last = i; break; }
        }
        feats.push(last >= 0 ? (N - 1 - last) : N);
    }
    for (const w of WINDOWS) {
        for (let c = 0; c < 50; c++) {
            let sm = 0;
            for (let i = N - w; i < N; i++) sm += y[i][c];
            feats.push(sm / w);
        }
    }
    return feats;
}

function probabilities(digits: number[][], nEstimators: number): number[] {
    const { X, y } = buildMatrices(digits);
    const Xrow = futureFeatures(y);
    const N = y.length;
    const startTrain = Math.max(25, N - 300);
    const Xtrain = X.slice(startTrain, N);
    const probs: number[] = [];
    for (let c = 0; c < 50; c++) {
        const ytrain = Xtrain.map((_, i) => y[startTrain + i][c]);
        const clf = new RandomForestClassifier({
            nEstimators,
            maxFeatures: 14,
            replacement: true,
            useSampleBagging: true,
            seed: 42,
            noOOB: true,
            treeOptions: { maxDepth: 5 },
        } as any);
        clf.train(Xtrain, ytrain);
        const p = (clf as any).predictProbability([Xrow], 1);
        probs.push(Array.isArray(p) ? p[0] : p);
    }
    return probs;
}

const ctx: any = self;
ctx.onmessage = (e: MessageEvent) => {
    const { id, digits, nEstimators } = e.data as { id: number; digits: number[][]; nEstimators: number };
    try {
        ctx.postMessage({ id, probs: probabilities(digits, nEstimators || 100) });
    } catch (err: any) {
        ctx.postMessage({ id, error: String(err?.message ?? err) });
    }
};
