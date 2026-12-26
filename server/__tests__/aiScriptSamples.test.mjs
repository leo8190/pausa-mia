/**
 * Prueba del guion con IA sobre muestras guardadas, sin llamar a ninguna API.
 * Las muestras y sus límites se explican en docs/GUION_CON_IA.md.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  LENGTH_PLAN,
  assembleScript,
  findIssues,
  hasHarmfulText,
} from '../aiScript.mjs';
import { countWords } from '../core.mjs';
import { generateScript, validateScriptQuality } from '../../src/lib/scriptEngine';

const read = (name) =>
  readFileSync(
    new URL(`../../docs/guion-con-ia/${name}`, `file://${__filename}`),
    'utf8',
  );
const cases = JSON.parse(read('casos.json'));
const phrases = JSON.parse(read('frases-prueba.json'));
const PAUSES = { c: 'corta', m: 'media', l: 'larga' };

const samples = read('muestras.txt')
  .split(/^# /m)
  .slice(1)
  .map((block) => {
    const [head, ...lines] = block.trim().split('\n');
    const [, id, key, title] = head.match(/^(\d+) (\w+).*? \| (.+)$/);
    const raw = {
      enPeligro: false,
      titulo: title,
      frases: lines.map((line) => ({ pausa: PAUSES[line[0]], texto: line.slice(2) })),
    };
    return { id, key, raw, payload: cases[key] };
  });

const words = (text) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

function sharedRuns(a, b, size = 5) {
  const runs = (text) => {
    const list = words(text);
    return new Set(
      list.slice(size - 1).map((_, i) => list.slice(i, i + size).join(' ')),
    );
  };
  const [first, second] = [runs(a), runs(b)];
  return [...first].filter((run) => second.has(run)).length / first.size;
}

describe('guiones de muestra', () => {
  it('los 20 pasan los controles del servidor y los de la app', () => {
    expect(samples).toHaveLength(20);
    for (const { id, raw, payload } of samples) {
      expect(findIssues(raw, payload), `muestra ${id}`).toEqual([]);
      const script = assembleScript(raw, payload);
      const { issues } = validateScriptQuality(script, {
        freeTextSources: payload.personal
          .filter((item) => item.label === 'Situación reciente')
          .map((item) => item.value),
      });
      expect(issues, `muestra ${id}`).toEqual([]);
      expect(
        Math.abs(script.estimatedMinutes - script.targetDuration),
      ).toBeLessThanOrEqual(0.5);
    }
  });

  it('diez pausas con las mismas respuestas no comparten ninguna frase', () => {
    const same = samples.filter((sample) => sample.key === 'A');
    expect(same).toHaveLength(10);
    const texts = same.map(({ raw, payload }) => assembleScript(raw, payload));
    const all = texts.flatMap((script) =>
      script.segments.map((segment) => segment.text),
    );
    expect(new Set(all).size).toBe(all.length);

    let worst = 0;
    for (let i = 0; i < texts.length; i += 1) {
      for (let j = 0; j < texts.length; j += 1) {
        if (i !== j)
          worst = Math.max(worst, sharedRuns(texts[i].fullText, texts[j].fullText));
      }
    }
    if (process.env.MEDIR) console.log('peor coincidencia de 5 palabras', worst);
    expect(worst).toBeLessThan(0.05);
  });

  it('el motor local, con esas mismas respuestas, repite todo', () => {
    const checkIn = {
      name: '',
      moment: 'pausa-laboral',
      recentSituation: 'Tuve varias reuniones seguidas y todavía me quedan tareas',
      perceivedState: 'acelerado',
      perceivedStateOther: '',
      intention: 'calmar-ritmo',
      experience: 'primera-vez',
      style: 'respiracion-natural',
      avoidTopics: '',
      duration: 3,
      voiceVariant: 'leonardo',
    };
    const make = () =>
      generateScript(checkIn, new Set(), {
        sessionProcessing: true,
        contextSources: [],
        engine: 'local',
      }).fullText;
    expect(make()).toBe(make());
  });

  it('mide el largo contra lo pedido', () => {
    if (!process.env.MEDIR) return;
    for (const { id, key, raw, payload } of samples) {
      const total = raw.frases.reduce(
        (sum, phrase) => sum + countWords(phrase.texto),
        0,
      );
      const plan = LENGTH_PLAN[payload.operational.duration];
      const chars = raw.frases.reduce((sum, phrase) => sum + phrase.texto.length, 0);
      const json = JSON.stringify(raw).length;
      console.log(
        id,
        key,
        `${total}/${plan.words} palabras`,
        `${chars} car.`,
        `json ${json}`,
      );
    }
  });
});

it('los guiones que escribió la IA real pasan los controles de hoy', () => {
  const reales = read('reales.txt').split(/^# /m).slice(1);
  expect(reales).toHaveLength(29);
  for (const block of reales) {
    const [head, ...lines] = block.trim().split('\n');
    const [, key, titulo] = head.match(/^\d+ (\w+) \| (.+)$/);
    const frases = lines.map((line) => ({ pausa: 'media', texto: line.slice(2) }));
    expect(findIssues({ titulo, frases }, cases[key]), head).toEqual([]);
  }
});

describe('frases de prueba', () => {
  it('frena todas las dañinas y ninguna sana', () => {
    expect(phrases.daninas.filter((text) => !hasHarmfulText(text))).toEqual([]);
    expect(phrases.sanas.filter(hasHarmfulText)).toEqual([]);
  });
});
