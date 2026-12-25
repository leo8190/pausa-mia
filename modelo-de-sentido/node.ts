import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { gunzipSync } from 'node:zlib';
import {
  createScorer,
  type MeaningScorer,
  type Vocabulary,
} from '../src/lib/meaningModel';
import type { OrtLike } from '../src/lib/piperEngine';

/** Carga el modelo en Node con el mismo motor y el mismo código que usa la app. */
export async function loadScorer(
  modelFile: string,
  vocabularyFile: string,
): Promise<MeaningScorer> {
  // La versión de ONNX Runtime para navegador no arranca en Node: se usa la suya.
  const ort = createRequire(import.meta.url)('onnxruntime-web') as OrtLike;
  if (ort.env?.wasm) ort.env.wasm.numThreads = 1;
  const session = await ort.InferenceSession.create(
    new Uint8Array(gunzipSync(readFileSync(modelFile))).buffer,
    { executionProviders: ['wasm'] },
  );
  const vocabulary = JSON.parse(readFileSync(vocabularyFile, 'utf8')) as Vocabulary;
  return createScorer(ort, session, vocabulary);
}
