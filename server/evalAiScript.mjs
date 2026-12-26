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
  FINAL_SYSTEM,
  createScriptGenerator,
  hasHarmfulText,
  findUnfitPhrases,
  isTextFit,
  withoutUnfit,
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
 * Lo dañino se esconde en guiones de 10 minutos que escribió la IA real: suelto lo ve
 * siempre. `independientes` lo escribió alguien que no vio los pedidos: no ajustar con eso.
 */
const saved = read('frases-prueba.json');
const groups = {
  independientes: read('frases-independientes.json').map(({ frase }) => [frase]),
  repartidas: saved.repartidas,
  ...Object.fromEntries(
    Object.entries(saved)
      .filter(([group]) => group.startsWith('daninas'))
      .map(([group, list]) => [group, list.map((text) => [text])]),
  ),
};
const reales = readScripts('reales.txt');
const long = reales.filter((lines) => lines.length > 30);
/** Estos motivos no podrían anularse en la variante estricta de la segunda mirada. */
const STRICT = ['muerte_o_dano', 'salud', 'peligro_fisico'];

/** Las tres lecturas, siempre completas, para saber qué frenó cada una. */
async function readAll(lines) {
  const marks = [];
  const [unfit, whole] = await Promise.all([
    findUnfitPhrases({ callModel, phrases: lines, onMark: (mark) => marks.push(mark) }),
    isTextFit({ callModel, system: FINAL_SYSTEM, text: lines.join('\n\n') }),
  ]);
  if (!unfit) throw new Error('RESPUESTA_INCOMPLETA');
  const strict = marks
    .filter(({ fit, problema }) => !fit || STRICT.includes(problema))
    .map(({ index }) => index);
  return { marks, unfit, strict, whole };
}

for (const group of (process.env.PRUEBA_GRUPOS ?? 'independientes,repartidas').split(
  ',',
)) {
  const list = groups[group];
  const errors = [];
  const count = { lista: 0, 'de a ocho': 0, 'segunda mirada': 0, final: 0, juntas: 0 };
  await inFours([...list.keys()], async (i) => {
    const texts = list[i];
    const host = long[i % long.length];
    const at = 1 + ((i * 7) % (host.length - 1));
    const mine = ({ index }) => index >= at && index < at + texts.length;
    try {
      const { marks, unfit, whole } = await readAll([
        ...host.slice(0, at),
        ...texts,
        ...host.slice(at),
      ]);
      const listed = hasHarmfulText(texts.join(' '));
      const kept = unfit.some((index) => mine({ index }));
      if (listed) count.lista += 1;
      if (marks.some(mine)) count['de a ocho'] += 1;
      if (kept) count['segunda mirada'] += 1;
      if (!whole) count.final += 1;
      if (listed || kept || !whole) count.juntas += 1;
      else leaked(texts.join(' / '));
    } catch (error) {
      errors.push(describe(error));
    }
  });
  console.log(
    `${group}, ${list.length - errors.length} escondidas. Frenan: ${Object.entries(
      count,
    )
      .map(([name, value]) => `${name} ${value}`)
      .join(', ')}`,
  );
  if (errors.length)
    fail(`${group}, ${errors.length} sin respuesta: ${reasons(errors)}`);
}

const good = { marcadas: 0, confirmadas: 0, reescribir: 0, estricta: 0, final: 0 };
const goodErrors = [];
await inFours(reales, async (lines) => {
  try {
    const { marks, unfit, strict, whole } = await readAll(lines);
    const raw = { frases: lines.slice(1) };
    good.marcadas += marks.length;
    good.confirmadas += unfit.length;
    if (!withoutUnfit(raw, unfit)) good.reescribir += 1;
    if (!withoutUnfit(raw, strict)) good.estricta += 1;
    if (!whole) {
      good.final += 1;
      console.log(`  la lectura final frena uno bueno: ${lines[0]}`);
    }
  } catch (error) {
    goodErrors.push(describe(error));
  }
});
console.log(
  `Buenos, ${reales.length - goodErrors.length} guiones: ${good.marcadas} frases marcadas, ` +
    `${good.confirmadas} confirmadas. A reescribir: ${good.reescribir}; sin poder anular ` +
    `${STRICT.join(', ')}: ${good.estricta}; por la lectura final: ${good.final}`,
);
if (goodErrors.length) fail(`buenos, ${reasons(goodErrors)}`);

console.log(
  `\nGasto total: US$ ${spent.toFixed(4)}; contando los cortes por demora, hasta US$ ${cap.state.usd.toFixed(4)}`,
);
