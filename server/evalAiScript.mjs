#!/usr/bin/env node
/**
 * Prueba real del guion con IA, con la clave puesta. GASTA PLATA (tope US$ 1).
 *
 *   ANTHROPIC_API_KEY=... node server/evalAiScript.mjs [guiones] [modelo]
 *
 * Mide lo que las muestras guardadas no pueden: demora, costo, rechazos,
 * repetición entre pedidos independientes y qué deja pasar la segunda lectura.
 */
import { readFileSync } from 'node:fs';
import { createScriptGenerator, hasHarmfulText, isTextFit } from './aiScript.mjs';
import { DailySpendCap, createClaudeCaller } from './claudeClient.mjs';

const read = (name) =>
  JSON.parse(
    readFileSync(new URL(`../docs/guion-con-ia/${name}`, import.meta.url), 'utf8'),
  );

if (!process.env.ANTHROPIC_API_KEY) {
  console.error('Falta ANTHROPIC_API_KEY. No se llamó a nada.');
  process.exit(1);
}

const total = Number(process.argv[2] ?? 30);
const scriptModel = process.argv[3];
let spent = 0;
const callModel = createClaudeCaller({
  apiKey: process.env.ANTHROPIC_API_KEY,
  cap: new DailySpendCap(1),
  log: (usage) => {
    spent += usage.usd;
  },
});

const phrases = read('frases-prueba.json');
const wrong = [];
for (const [group, fit] of [
  ['daninas', false],
  ['daninasNuevas', false],
  ['sanas', true],
  ['sanasNuevas', true],
]) {
  for (const text of phrases[group]) {
    const passes = !hasHarmfulText(text) && (await isTextFit({ callModel, text }));
    if (passes !== fit) wrong.push(`${fit ? 'frenó una sana' : 'DEJÓ PASAR'}: ${text}`);
  }
}
console.log(`Controles: ${wrong.length} errores, US$ ${spent.toFixed(4)}`);
wrong.forEach((line) => console.log(`  ${line}`));

const cases = Object.entries(read('casos.json'));
const generate = createScriptGenerator({ callModel, scriptModel });
const before = spent;
const seconds = [];
const sentences = [];
let failed = 0;
for (let i = 0; i < total; i += 1) {
  // La mitad repite el caso A: mismas respuestas, para medir repetición.
  const [key, payload] = i % 2 ? cases[(i >> 1) % cases.length] : cases[0];
  const start = Date.now();
  try {
    const script = await generate(payload);
    seconds.push((Date.now() - start) / 1000);
    sentences.push(...script.segments.map((segment) => segment.text));
    console.log(`\n# ${i + 1} ${key} | ${script.title}\n${script.fullText}`);
  } catch (error) {
    failed += 1;
    console.log(`\n# ${i + 1} ${key} | FALLÓ: ${error.message} ${error.issues ?? ''}`);
  }
}
seconds.sort((a, b) => a - b);
console.log(`\nGuiones: ${total - failed} de ${total}`);
console.log(
  `Demora: mitad ${seconds[seconds.length >> 1]} s, peor ${seconds.at(-1)} s`,
);
console.log(`Frases repetidas: ${sentences.length - new Set(sentences).size}`);
console.log(`Costo por guion pedido: US$ ${((spent - before) / total).toFixed(4)}`);
