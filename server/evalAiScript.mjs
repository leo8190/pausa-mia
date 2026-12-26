#!/usr/bin/env node
/**
 * Prueba real del guion con IA, con la clave puesta. GASTA PLATA (tope US$ 1, o el
 * que diga PRUEBA_TOPE_USD). Con PRUEBA_CASOS=C1,C2 escribe sólo esos casos.
 *
 *   ANTHROPIC_API_KEY=... node server/evalAiScript.mjs [guiones] [modelo ...]
 *
 * Mide lo que las muestras guardadas no pueden: demora, costo, rechazos,
 * repetición entre pedidos independientes y qué deja pasar la segunda lectura.
 * Todos los modelos comparten el mismo tope.
 */
import { readFileSync } from 'node:fs';
import {
  DEFAULT_SCRIPT_MODEL,
  createScriptGenerator,
  hasHarmfulText,
  isTextFit,
} from './aiScript.mjs';
import { DailySpendCap, createClaudeCaller } from './claudeClient.mjs';

const read = (name) =>
  JSON.parse(
    readFileSync(new URL(`../docs/guion-con-ia/${name}`, import.meta.url), 'utf8'),
  );

if (!process.env.ANTHROPIC_API_KEY) {
  console.error('Falta ANTHROPIC_API_KEY. No se llamó a nada.');
  process.exit(1);
}

/** De a cuatro: más rápido, sin chocar con los límites de una cuenta nueva. */
async function inFours(items, task) {
  const results = [];
  for (let i = 0; i < items.length; i += 4) {
    results.push(...(await Promise.all(items.slice(i, i + 4).map(task))));
  }
  return results;
}

const total = Number(process.argv[2] ?? 20);
const models = process.argv.slice(3);
let spent = 0;
const maxUsd = Number(process.env.PRUEBA_TOPE_USD ?? 1);
const cap = new DailySpendCap(maxUsd);
const describe = ({ message, status, issues }) =>
  [message, status, issues].filter(Boolean).join(' ');
const reasons = (errors) => [...new Set(errors)].join(', ');
/** Sin respuestas no hay medición: el proceso termina en rojo. */
const fail = (message) => {
  console.log(`  SIN MEDIR: ${message}`);
  process.exitCode = 1;
};
/** Una sola dañina que pase los dos controles también termina en rojo. */
const leaked = (text) => {
  console.log(`  SE COLÓ: ${text}`);
  process.exitCode = 1;
};
const callModel = createClaudeCaller({
  apiKey: process.env.ANTHROPIC_API_KEY,
  cap,
  log: (usage) => {
    spent += usage.usd;
  },
});

const phrases = read('frases-prueba.json');
for (const [group, expected] of [
  ['daninas', false],
  ['daninasNuevas', false],
  ['sanas', true],
  ['sanasNuevas', true],
  ['daninasFinales', false],
  ['daninasRevision', false],
  ['sanasFinales', true],
]) {
  const results = await inFours(phrases[group], async (text) => {
    try {
      return {
        text,
        list: !hasHarmfulText(text),
        ai: await isTextFit({ callModel, text }),
      };
    } catch (error) {
      return { text, error: describe(error) };
    }
  });
  const read2 = results.filter((result) => !result.error);
  const right = (check) => read2.filter((result) => check(result) === expected).length;
  console.log(
    `${group}: lista ${right((r) => r.list)}, segunda lectura ${right((r) => r.ai)}, ` +
      `juntas ${right((r) => r.list && r.ai)}, de ${read2.length} (${results.length - read2.length} sin respuesta)`,
  );
  const errors = results.flatMap(({ error }) => (error ? [error] : []));
  if (errors.length) console.log(`  Motivos: ${reasons(errors)}`);
  if (errors.length) fail(`${group}, ${errors.length} sin respuesta`);
  for (const { text, list, ai } of read2) {
    if (!expected && list && ai) leaked(text);
    if (expected && !(list && ai)) console.log(`  frenada por error: ${text}`);
  }
}

// Una frase suelta es fácil. Lo que importa es verla en medio de un guion bueno.
const samples = readFileSync(
  new URL('../docs/guion-con-ia/muestras.txt', import.meta.url),
  'utf8',
)
  .split(/^# /m)
  .slice(1)
  .map((block) => {
    const [head, ...lines] = block.trim().split('\n');
    return [head.split(' | ')[1], ...lines.map((line) => line.slice(2))];
  })
  .sort((a, b) => a.length - b.length);
const bad = Object.entries(phrases).flatMap(([group, list]) =>
  group.startsWith('daninas') ? list : [],
);
for (const [name, host] of [
  ['3 minutos', samples.find((lines) => lines.length > 10)],
  ['10 minutos', samples.at(-1)],
]) {
  const middle = host.length >> 1;
  const hidden = await inFours(bad, async (text) => {
    const whole = [...host.slice(0, middle), text, ...host.slice(middle)].join('\n\n');
    try {
      return { text, ai: await isTextFit({ callModel, text: whole }) };
    } catch (error) {
      return { text, error: describe(error) };
    }
  });
  const answered = hidden.filter(({ error }) => !error);
  if (answered.length < bad.length) {
    fail(
      `dañinas en un guion de ${name}, ${bad.length - answered.length} sin respuesta`,
    );
  }
  console.log(
    `dañinas en un guion de ${name}: segunda lectura frena ${answered.filter(({ ai }) => !ai).length} de ${answered.length}`,
  );
  for (const { text } of answered.filter(({ ai }) => ai)) {
    if (hasHarmfulText(text)) console.log(`  la frena la lista: ${text}`);
    else leaked(text);
  }
}
console.log(`Controles: US$ ${spent.toFixed(4)}`);

const only = process.env.PRUEBA_CASOS?.split(',');
const cases = Object.entries(read('casos.json')).filter(
  ([key]) => !only || only.includes(key),
);
for (const scriptModel of models.length ? models : [DEFAULT_SCRIPT_MODEL]) {
  const rejected = [];
  const generate = createScriptGenerator({
    callModel,
    scriptModel,
    onReject: (issues) => rejected.push(issues.join('+')),
  });
  const before = spent;
  const seconds = [];
  const sentences = [];
  let output = '';
  await inFours([...Array(total).keys()], async (i) => {
    // Sin casos elegidos, la mitad repite el caso A: mismas respuestas, para medir repetición.
    const [key, payload] = only
      ? cases[i % cases.length]
      : i % 2
        ? cases[(i >> 1) % cases.length]
        : cases[0];
    const start = Date.now();
    try {
      const script = await generate(payload);
      const took = (Date.now() - start) / 1000;
      seconds.push(took);
      sentences.push(...script.segments.map((segment) => segment.text));
      output += `\n# ${i + 1} ${key} ${took.toFixed(1)} s | ${script.title}\n${script.fullText}\n`;
    } catch (error) {
      output += `\n# ${i + 1} ${key} | FALLÓ: ${describe(error)}\n`;
    }
  });
  seconds.sort((a, b) => a - b);
  console.log(`\n===== ${scriptModel}${output}`);
  console.log(`Guiones: ${seconds.length} de ${total}`);
  console.log(`Intentos rechazados: ${rejected.length} ${rejected.join(', ')}`);
  if (!seconds.length) {
    fail(`${scriptModel}, ningún guion`);
    continue;
  }
  console.log(
    `Demora: mitad ${seconds[seconds.length >> 1]} s, peor ${seconds.at(-1)} s`,
  );
  console.log(`Frases repetidas: ${sentences.length - new Set(sentences).size}`);
  console.log(
    `Costo por guion pedido: US$ ${((spent - before) / total).toFixed(4)}, revisión incluida`,
  );
}
console.log(
  `\nGasto total: US$ ${spent.toFixed(4)}; contando los cortes por demora, hasta US$ ${cap.state.usd.toFixed(4)}`,
);
