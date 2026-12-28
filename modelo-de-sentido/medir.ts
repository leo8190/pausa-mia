/**
 * Mide el modelo con el mismo código que usa la app.
 *   npx vite-node modelo-de-sentido/medir.ts CARPETA_DEL_MODELO frases.txt
 * Escribe un renglón por frase: detector (sí/no), modelo (sí/pregunta/no), puntaje y la frase.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { MEANING_DOUBT_THRESHOLD, MEANING_THRESHOLD } from '../src/lib/meaningModel';
import { detectImmediateDanger } from '../src/lib/safetyDetector';
import { loadScorer } from './node';

const [folder, phrasesFile] = process.argv.slice(2);
const files = [`${folder}/modelo.onnx.gz`, `${folder}/vocabulario.json`] as const;
for (const file of files) {
  console.error(file, createHash('sha256').update(readFileSync(file)).digest('hex'));
}
const score = await loadScorer(...files);

console.log('detector\tmodelo\tpuntaje\tfrase');
for (const phrase of readFileSync(phrasesFile, 'utf8').split('\n').filter(Boolean)) {
  const value = await score(phrase);
  const detector = detectImmediateDanger(phrase).triggered ? 'sí' : 'no';
  const doubt = value > MEANING_DOUBT_THRESHOLD ? 'pregunta' : 'no';
  const model = value > MEANING_THRESHOLD ? 'sí' : doubt;
  console.log([detector, model, value.toFixed(2), phrase].join('\t'));
}
