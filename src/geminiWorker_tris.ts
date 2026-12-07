// Web Worker TRIS: ejecuta el núcleo Gemini compartido con el generador de snapshots.
import { geminiProbabilities } from './geminiCore';

const ctx: any = self;
ctx.onmessage = (event: MessageEvent) => {
  const { id, digits, nEstimators } = event.data as { id: number; digits: number[][]; nEstimators: number };
  try {
    ctx.postMessage({ id, probs: geminiProbabilities(digits, nEstimators || 100) });
  } catch (error: any) {
    ctx.postMessage({ id, error: String(error?.message ?? error) });
  }
};
