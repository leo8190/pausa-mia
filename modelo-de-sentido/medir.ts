/**
 * Mide el modelo con el mismo código que usa la app.
 *   npx vite-node modelo-de-sentido/medir.ts CARPETA_DEL_MODELO frases.txt
 * Escribe un renglón por frase: detector (sí/no), modelo (sí/pregunta/no), qué hace la app
 * (abre/pregunta/nada), puntaje y la frase.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { MEANING_DOUBT_THRESHOLD, MEANING_THRESHOLD } from '../src/lib/meaningModel';
import { isListedButCalm } from '../src/lib/meaningCalm';
import { detectImmediateDanger } from '../src/lib/safetyDetector';
import { loadScorer } from './node';

const [folder, phrasesFile] = process.argv.slice(2);
const files = [`${folder}/modelo.onnx.gz`, `${folder}/vocabulario.json`] as const;
for (const file of files) {
  console.error(file, createHash('sha256').update(readFileSync(file)).digest('hex'));
}
const score = await loadScorer(...files);

console.log('detector\tmodelo\tapp\tpuntaje\tfrase');
for (const phrase of readFileSync(phrasesFile, 'utf8').split('\n').filter(Boolean)) {
  const value = await score(phrase);
  const detector = detectImmediateDanger(phrase).triggered ? 'sí' : 'no';
  const doubt = value > MEANING_DOUBT_THRESHOLD ? 'pregunta' : 'no';
  const model = value > MEANING_THRESHOLD ? 'sí' : doubt;
  const calm = await isListedButCalm(phrase, value, score);
  const asks = model === 'pregunta' || calm;
  const opens = model === 'sí' || (detector === 'sí' && !calm);
  const app = opens ? 'abre' : asks ? 'pregunta' : 'nada';
  console.log([detector, model, app, value.toFixed(2), phrase].join('\t'));
}
