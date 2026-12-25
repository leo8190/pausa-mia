/**
 * Calcula MEANING_THRESHOLD con frases que cada modelo de control no vio al entrenar.
 *   npx vite-node modelo-de-sentido/umbral.ts SALIDA_DE_ENTRENAR
 * Falla si el modelo final reconoce menos frases de las que ya vio que los de control de las
 * suyas: es la señal de que puntúa en otra escala y el umbral no le sirve.
 */
import { existsSync, readFileSync } from 'node:fs';
import type { MeaningScorer } from '../src/lib/meaningModel';
import { loadScorer } from './node';

/** Parte de las frases comunes no vistas que puede abrir por error. */
const EVERYDAY_ALLOWED = 0.02;
/** Frases de crisis ya vistas que se prueban en cada modelo. */
const SEEN_SAMPLE = 200;

const [folder] = process.argv.slice(2);
const vocabulary = `${folder}/vocabulario.json`;
const allCrisis = (
  JSON.parse(readFileSync(new URL('./frases.json', import.meta.url), 'utf8')) as {
    crisis: string[];
  }
).crisis;

async function scoreSeen(score: MeaningScorer, hidden: Set<string>): Promise<number[]> {
  const seen = allCrisis.filter((phrase) => !hidden.has(phrase));
  const step = seen.length / SEEN_SAMPLE;
  const scores: number[] = [];
  for (let i = 0; i < SEEN_SAMPLE; i += 1) {
    scores.push(await score(seen[Math.floor(i * step)]));
  }
  return scores;
}

const crisis: number[] = [];
const everyday: number[] = [];
const seenByControls: number[] = [];
for (let part = 0; existsSync(`${folder}/control-${part}`); part += 1) {
  const control = `${folder}/control-${part}`;
  const score = await loadScorer(`${control}/modelo.onnx.gz`, vocabulary);
  const unseen = JSON.parse(readFileSync(`${control}/no-vistas.json`, 'utf8')) as [
    string,
    boolean,
  ][];
  for (const [phrase, isCrisis] of unseen) {
    (isCrisis ? crisis : everyday).push(await score(phrase));
  }
  const hidden = new Set(unseen.map(([phrase]) => phrase));
  seenByControls.push(...(await scoreSeen(score, hidden)));
}

const share = (values: number[], threshold: number) =>
  values.filter((value) => value > threshold).length / values.length;
everyday.sort((a, b) => b - a);
const threshold = everyday[Math.floor(everyday.length * EVERYDAY_ALLOWED)];

const final = await loadScorer(`${folder}/modelo.onnx.gz`, vocabulary);
const seen = await scoreSeen(final, new Set());

const percent = (value: number) => `${Math.round(value * 100)} %`;
console.log(`umbral ${threshold.toFixed(2)}`);
console.log(`crisis no vistas ${percent(share(crisis, threshold))}`);
console.log(`crisis vistas, control ${percent(share(seenByControls, threshold))}`);
console.log(`crisis vistas, modelo final ${percent(share(seen, threshold))}`);
if (share(seen, threshold) < share(seenByControls, threshold)) process.exitCode = 1;
