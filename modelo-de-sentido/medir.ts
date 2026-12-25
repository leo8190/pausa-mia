/**
 * Mide el modelo con el mismo código que usa la app.
 *   npx vite-node modelo-de-sentido/medir.ts CARPETA_DEL_MODELO frases.txt
 * Escribe un renglón por frase: PR 52 (sí/no), modelo (sí/no), puntaje y la frase.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  createScorer,
  MEANING_THRESHOLD,
  type Vocabulary,
} from '../src/lib/meaningModel';
import type { OrtLike } from '../src/lib/piperEngine';
import { detectImmediateDanger } from '../src/lib/safetyDetector';

const [folder, phrasesFile] = process.argv.slice(2);
const model = readFileSync(`${folder}/modelo.onnx`);
const vocabulary = readFileSync(`${folder}/vocabulario.json`);
for (const [name, data] of Object.entries({ modelo: model, vocabulario: vocabulary })) {
  console.error(name, createHash('sha256').update(data).digest('hex'));
}

// La versión que usa el navegador no arranca en Node: se usa la de Node, mismo motor.
const ort = createRequire(import.meta.url)('onnxruntime-web') as OrtLike;
ort.env!.wasm!.numThreads = 1;
const session = await ort.InferenceSession.create(new Uint8Array(model).buffer, {
  executionProviders: ['wasm'],
});
const score = createScorer(
  ort,
  session,
  JSON.parse(vocabulary.toString()) as Vocabulary,
);

console.log('detector\tmodelo\tpuntaje\tfrase');
for (const phrase of readFileSync(phrasesFile, 'utf8').split('\n').filter(Boolean)) {
  const value = await score(phrase);
  const detector = detectImmediateDanger(phrase).triggered;
  console.log(
    [
      detector ? 'sí' : 'no',
      value > MEANING_THRESHOLD ? 'sí' : 'no',
      value.toFixed(2),
      phrase,
    ].join('\t'),
  );
}
