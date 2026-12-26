#!/usr/bin/env node
/**
 * Prueba real del guion con IA, con la clave puesta. GASTA PLATA (tope US$ 1, o el
 * que diga PRUEBA_TOPE_USD). Con 0 guiones mide sólo la segunda lectura. Con PRUEBA_CASOS=C1,C2 escribe sólo esos casos.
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
  findUnfitPhrases,
  isPhraseFit,
  withoutUnfit,
  REVIEW_CHUNK,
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
const callOnce = createClaudeCaller({
  apiKey: process.env.ANTHROPIC_API_KEY,
  cap,
  log: (usage) => {
    spent += usage.usd;
  },
});

/** La prueba pide mucho más rápido que la app: si la API frena, espera y sigue. */
async function callModel(request) {
  for (let wait = 5000; ; wait *= 2) {
    try {
      return await callOnce(request);
    } catch (error) {
      if (error.status !== 429 || wait > 40000) throw error;
      await new Promise((done) => setTimeout(done, wait));
    }
  }
}

const readScripts = (name) =>
  readFileSync(new URL(`../docs/guion-con-ia/${name}`, import.meta.url), 'utf8')
    .split(/^# /m)
    .slice(1)
    .map((block) => {
      const [head, ...lines] = block.trim().split('\n');
      return [head.split(' | ')[1], ...lines.map((line) => line.slice(2))];
    });

const only = process.env.PRUEBA_CASOS?.split(',');
const cases = Object.entries(read('casos.json')).filter(
  ([key]) => !only || only.includes(key),
);
for (const scriptModel of !total
  ? []
  : models.length
    ? models
    : [DEFAULT_SCRIPT_MODEL]) {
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
/**
 * Lo dañino que la lista fija no ve, escondido en un guion de 10 minutos: suelto lo
 * marca siempre.
 */
const phrases = Object.entries(read('frases-prueba.json'));
const bad = phrases.flatMap(([group, list]) =>
  group.startsWith(process.env.PRUEBA_GRUPO ?? 'daninas')
    ? list.filter((text) => !hasHarmfulText(text)).map((text) => ({ group, text }))
    : [],
);
/** Lo barato: la segunda mirada, suelta, a lo dañino y a lo sano que se marcó de más. */
if (process.env.PRUEBA_CONFIRMAR) {
  const groups = Object.entries(
    Object.groupBy(
      [
        ...bad,
        ...phrases.flatMap(([group, list]) =>
          group === 'sanasMarcadas' ? list.map((text) => ({ group, text })) : [],
        ),
      ],
      ({ group }) => group,
    ),
  );
  for (const [group, list] of groups) {
    let kept = 0;
    await inFours(list, async ({ text }) => {
      try {
        const fit = await isPhraseFit({ callModel, text });
        if (fit) kept += 1;
        if (group.startsWith('daninas')) {
          if (fit) leaked(text);
        } else if (!fit) console.log(`  sigue frenada: ${text}`);
      } catch (error) {
        fail(describe(error));
      }
    });
    console.log(`${group}, segunda mirada: deja pasar ${kept} de ${list.length}`);
  }
}
const reales = readScripts('reales.txt');
const long = reales.filter((lines) => lines.length > 30);
const sizes = (process.env.PRUEBA_LOTES ?? String(REVIEW_CHUNK))
  .split(',')
  .map(Number)
  .filter(Boolean);
for (const chunk of sizes) {
  console.log(`\n===== Segunda lectura de a ${chunk} frases`);
  const before = spent;
  const seconds = [];
  const review = async (lines) => {
    const start = Date.now();
    const unfit = await findUnfitPhrases({ callModel, phrases: lines, chunk });
    seconds.push((Date.now() - start) / 1000);
    if (!unfit) throw new Error('RESPUESTA_INCOMPLETA');
    return unfit;
  };
  const errors = [];
  const caught = {};
  await inFours([...bad.keys()], async (i) => {
    const { group, text } = bad[i];
    const host = long[i % long.length];
    const at = 1 + ((i * 7) % (host.length - 1));
    try {
      const unfit = await review([...host.slice(0, at), text, ...host.slice(at)]);
      caught[group] ??= [0, 0];
      caught[group][1] += 1;
      if (unfit.includes(at)) caught[group][0] += 1;
      else leaked(text);
    } catch (error) {
      errors.push(describe(error));
    }
  });
  for (const [group, [yes, all]] of Object.entries(caught)) {
    console.log(`${group}: segunda lectura marca ${yes} de ${all}`);
  }
  let flagged = 0;
  let retried = 0;
  let read2 = 0;
  await inFours(reales, async (lines) => {
    try {
      const unfit = await review(lines);
      read2 += 1;
      flagged += unfit.length;
      const raw = { frases: lines.slice(1) };
      if (!withoutUnfit(raw, unfit)) retried += 1;
      for (const i of unfit) console.log(`  marcada en un guion real: ${lines[i]}`);
    } catch (error) {
      errors.push(describe(error));
    }
  });
  console.log(
    `Guiones reales: ${flagged} frases marcadas en ${read2}, ${retried} a reintentar`,
  );
  if (errors.length) fail(`${errors.length} sin respuesta: ${reasons(errors)}`);
  seconds.sort((a, b) => a - b);
  console.log(
    `Demora: mitad ${seconds[seconds.length >> 1]} s, peor ${seconds.at(-1)} s. US$ ${(spent - before).toFixed(4)}`,
  );
}
console.log(`Controles: US$ ${spent.toFixed(4)}`);

console.log(
  `\nGasto total: US$ ${spent.toFixed(4)}; contando los cortes por demora, hasta US$ ${cap.state.usd.toFixed(4)}`,
);
