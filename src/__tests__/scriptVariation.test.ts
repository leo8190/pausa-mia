import { describe, expect, it } from 'vitest';
import {
  ANTES_DE_ESTUDIAR,
  COLLECTIONS,
  RAPIDA_1_MIN,
  collectionCheckInFields,
} from '../lib/collections';
import { getPracticeConflicts } from '../lib/practiceCoherence';
import { charsToGenerate } from '../lib/recordedPhrases';
import { generateScript, validateScriptQuality } from '../lib/scriptEngine';
import { createBlankCheckIn } from '../lib/session';
import type {
  CheckInData,
  Duration,
  Intention,
  MeditationStyle,
  Moment,
} from '../types';

const CYCLE = 24;
const script = (checkIn: CheckInData, variation?: number) =>
  generateScript(checkIn, new Set(), { sessionProcessing: true, variation });
const texts = (checkIn: CheckInData, variation?: number) =>
  script(checkIn, variation).segments.map((segment) => segment.text);

const answers = (fields: Partial<CheckInData>): CheckInData => ({
  ...createBlankCheckIn(),
  voiceVariant: 'leonardo',
  ...fields,
});

const STYLES: MeditationStyle[] = [
  'respiracion-natural',
  'recorrido-corporal',
  'atencion-abierta',
  'autocompasion',
];
const INTENTIONS: Intention[] = [
  'calmar-ritmo',
  'concentrarse',
  'descansar',
  'aceptar-emocion',
  'volver-al-cuerpo',
  'con-el-futuro',
];
const MOMENTS: Moment[] = ['ahora', 'antes-de-dormir', 'al-despertar', 'pausa-laboral'];
/** En un minuto hay pocas frases; en diez entra casi todo lo grabado. */
const LEAST_FRESH: Record<Duration, number> = { 1: 0.25, 3: 0.5, 5: 0.35, 10: 0.1 };
const DURATIONS: Duration[] = [1, 3, 5, 10];

describe('una pausa distinta cada vez', () => {
  it.each([RAPIDA_1_MIN, ...COLLECTIONS, ANTES_DE_ESTUDIAR])(
    '$title: la siguiente trae frases que la anterior no tenía',
    (preset) => {
      const checkIn = answers(collectionCheckInFields(preset));
      const least = LEAST_FRESH[preset.duration];
      for (let turn = 1; turn <= CYCLE; turn++) {
        const before = texts(checkIn, turn - 1);
        const now = texts(checkIn, turn);
        const fresh = now.filter((text) => !before.includes(text)).length;
        expect(fresh / now.length).toBeGreaterThanOrEqual(least);
      }
    },
  );

  it('sin pausas anteriores, el guion es el de siempre', () => {
    const checkIn = answers(collectionCheckInFields(COLLECTIONS[0]));
    expect(texts(checkIn, 0)).toEqual(texts(checkIn));
  });

  it('en todas las combinaciones pasa los controles y usa sólo frases ya grabadas', () => {
    for (const style of STYLES)
      for (const intention of INTENTIONS)
        for (const moment of MOMENTS)
          for (const duration of DURATIONS) {
            const checkIn = answers({
              style,
              intention,
              moment,
              duration,
              experience: 'primera-vez',
            });
            for (let turn = 0; turn < CYCLE; turn++) {
              const result = script(checkIn, turn);
              const said = result.segments.map((segment) => segment.text);
              expect(validateScriptQuality(result, { checkIn }).issues).toEqual([]);
              expect(charsToGenerate(said)).toBe(0);
              expect(new Set(said).size).toBe(said.length);
              // Siempre se puede parar.
              expect(result.fullText).toContain('detenerte');
            }
          }
  }, 60_000);

  it('el recorrido corporal nunca baja ni saltea de vuelta a los pies', () => {
    const order = ['pies:', 'piernas', 'cadera', 'manos', 'brazos', 'espalda apoya'];
    for (let turn = 0; turn < CYCLE; turn++) {
      const said = texts(answers(collectionCheckInFields(COLLECTIONS[5])), turn);
      const places = order
        .map((part) => said.findIndex((text) => text.includes(part)))
        .filter((index) => index >= 0);
      expect(places).toEqual([...places].sort((a, b) => a - b));
    }
  });

  it('«si contar se vuelve un trabajo» nunca suena antes de proponer contar', () => {
    for (const duration of DURATIONS)
      for (let turn = 0; turn < CYCLE; turn++) {
        const said = texts(
          answers({
            ...collectionCheckInFields(COLLECTIONS[0]),
            duration,
          }),
          turn,
        );
        const stop = said.findIndex((text) => text.startsWith('Si contar'));
        const start = said.findIndex((text) => text.includes('contá cuatro'));
        if (stop >= 0) expect(start).toBeGreaterThanOrEqual(0);
        if (stop >= 0) expect(start).toBeLessThan(stop);
      }
  });

  it('a quien ya terminó una no le dice «si es tu primera vez»', () => {
    const checkIn = answers(collectionCheckInFields(COLLECTIONS[3]));
    expect(script(checkIn, 0).fullText).toContain('Si es tu primera vez');
    expect(script(checkIn, 1).fullText).not.toContain('Si es tu primera vez');
  });

  it('con temas a evitar nunca falla donde la primera pausa andaba', () => {
    const avoid = ['cuerpo', 'espalda, manos', 'pensamientos, atención', 'ritmo, aire'];
    for (const avoidTopics of avoid)
      for (const style of STYLES)
        for (const duration of DURATIONS) {
          const checkIn = answers({
            style,
            duration,
            avoidTopics,
            intention: 'calmar-ritmo',
            moment: 'ahora',
            experience: 'basica',
          });
          let works = true;
          try {
            works = validateScriptQuality(script(checkIn, 0), { checkIn }).valid;
          } catch {
            works = false;
          }
          if (!works) continue;
          for (let turn = 1; turn < CYCLE; turn++)
            expect(
              validateScriptQuality(script(checkIn, turn), { checkIn }).issues,
            ).toEqual([]);
        }
  }, 60_000);

  it('con un tema a evitar saca frases enteras: ni restos sueltos ni voz sin grabar', () => {
    // La única que puede faltar grabar es la corta que recuerda que se puede parar.
    const canStop = [
      'Si algo no te resulta cómodo, podés detenerte cuando quieras.',
      'Detenerte siempre es una opción.',
    ];
    const avoid = [
      ...['respiración', 'cuerpo', 'espalda', 'pecho', 'pensamientos', 'mente'],
      ...['sonidos', 'ojos', 'atención', 'ritmo', 'piernas, manos', 'descanso'],
    ];
    for (const avoidTopics of avoid)
      for (const style of STYLES)
        for (const duration of DURATIONS)
          for (const moment of ['ahora', 'antes-de-dormir'] as const) {
            const checkIn = answers({
              style,
              duration,
              moment,
              avoidTopics,
              intention: 'calmar-ritmo',
              experience: 'basica',
            });
            if (getPracticeConflicts(checkIn).length > 0) continue;
            for (let turn = 0; turn < CYCLE; turn += 5) {
              const result = script(checkIn, turn);
              const said = result.segments.map((segment) => segment.text);
              expect(validateScriptQuality(result, { checkIn }).issues).toEqual([]);
              expect(
                said.filter(
                  (text) => charsToGenerate([text]) > 0 && !canStop.includes(text),
                ),
              ).toEqual([]);
            }
          }
  }, 60_000);

  it('si sacar frases enteras la deja corta o sin cierre, conserva oraciones', () => {
    const long = answers({
      voiceVariant: 'es-neutro',
      style: 'recorrido-corporal',
      intention: 'calmar-ritmo',
      moment: 'ahora',
      experience: 'primera-vez',
      duration: 10,
    });
    const excluded = new Set(['intention']);
    for (const avoidTopics of [
      'piernas, manos, mandíbula, hombros',
      'peso, columna, silla, cama',
      'escucha',
      'nada',
      'falta',
      'vez',
    ])
      for (const variation of [0, 1, 7]) {
        const checkIn = { ...long, avoidTopics };
        const result = generateScript(checkIn, excluded, {
          sessionProcessing: true,
          variation,
        });
        expect(validateScriptQuality(result, { checkIn, excluded }).issues).toEqual([]);
      }

    const night = answers({
      ...collectionCheckInFields(COLLECTIONS[1]),
      avoidTopics: 'gracias, práctica, nada, moverse, sueño',
    });
    expect(night.moment).toBe('antes-de-dormir');
    expect(texts(night, 0).at(-1)).toBe('De acá en adelante, solamente descanso.');
  });

  it('con respuestas quitadas del resumen nunca falla donde la primera pausa andaba', () => {
    const fields = ['moment', 'intention', 'experience', 'style'];
    for (let mask = 1; mask < 2 ** fields.length; mask++) {
      const excluded = new Set(fields.filter((_, index) => mask & (2 ** index)));
      for (const experience of ['primera-vez', 'basica'] as const)
        for (const style of STYLES)
          for (const intention of INTENTIONS)
            for (const duration of DURATIONS) {
              const checkIn = answers({
                style,
                intention,
                duration,
                experience,
                moment: 'ahora',
              });
              const issues = (variation: number) =>
                validateScriptQuality(
                  generateScript(checkIn, excluded, {
                    sessionProcessing: true,
                    variation,
                  }),
                  { checkIn, excluded },
                ).issues;
              if (issues(0).length > 0) continue;
              for (const turn of [1, 2, 3, 7, 23]) expect(issues(turn)).toEqual([]);
            }
    }
  }, 60_000);

  it('aguanta un contador roto', () => {
    const checkIn = answers(collectionCheckInFields(COLLECTIONS[0]));
    expect(texts(checkIn, Number.MAX_VALUE).length).toBeGreaterThan(3);
  });
});
