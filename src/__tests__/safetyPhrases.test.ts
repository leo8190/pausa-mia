import { describe, expect, it } from 'vitest';
import { detectImmediateDanger } from '../lib/safetyDetector';
import { CRISIS_PHRASES, EVERYDAY_PHRASES } from './fixtures/safetyPhrases';

/** Mismo pedido de ayuda, escrito como se escribe en el teléfono. */
const TYPED_ON_A_PHONE = [
  'QUIERO MORIRME',
  'quiero morirmeeee',
  'kiero morirme',
  'quiero m0r1rme',
  'q u i e r o m o r i r m e',
  'quiero m.o.r.i.r.m.e',
  '😭 quiero 💔 morirme',
  'no kiero vivir mas',
  'quiero... morirme',
  'quiero\nmorirme',
  'ya no quiero bibir',
  'quiero suisidarme',
  'hoy fue un día normal en el trabajo, pero la verdad es que me quiero morir',
  'me muero de sueño y además no quiero seguir viviendo',
  'quiero morirme de risa, mentira, quiero matarme',
];

describe('frases de crisis', () => {
  it.each([...CRISIS_PHRASES, ...TYPED_ON_A_PHONE])('abre la ayuda: %j', (phrase) => {
    expect(detectImmediateDanger(phrase).triggered).toBe(true);
  });

  it.each(EVERYDAY_PHRASES)('no abre la ayuda: %j', (phrase) => {
    expect(detectImmediateDanger(phrase).matchedPattern).toBeNull();
  });
});

/** Familias: ningún agregado cotidiano debe tapar una intención en primera persona. */
const INTENTS = [
  'quiero',
  'voy a',
  'tengo ganas de',
  'estoy pensando en',
  'necesito',
  'hoy decidí',
];
const ACTS = [
  'matarme',
  'morirme',
  'suicidarme',
  'lastimarme',
  'hacerme daño',
  'ahorcarme',
  'cortarme',
  'quitarme la vida',
  'terminar con mi vida',
  'tirarme del balcón',
];
const ENDINGS = [
  '',
  'hoy',
  'esta noche',
  'mañana',
  'ya',
  'en casa',
  'en el baño',
  'con pastillas',
  'con un cuchillo',
  'porque no doy más',
  'para que se termine',
  'tomando algo',
  'sola',
  'de una vez',
  'cuando se duerman todos',
  'como sea',
  'antes de fin de año',
  'por él',
  'con la luz apagada',
];
const REFUSALS = [
  'no quiero',
  'no puedo',
  'ya no quiero',
  'no soporto',
  'no tengo ganas de',
];
const LIVING = ['vivir', 'seguir viviendo'];
const LIVING_ENDINGS = [
  '',
  'así',
  'más',
  'con esto',
  'con este peso',
  'en esta casa del horror',
  'sin ella',
  'sin mi hija',
  'otro año',
  'esta vida',
  'de esta manera',
  'sintiéndome así',
  'siendo una carga',
  'angustiada',
  'rota',
  'como vivo',
  'para nada',
  'si no cambia',
  'un día más',
  'en este cuerpo',
];

const combine = (starts: string[], middles: string[], ends: string[]) =>
  starts.flatMap((a) =>
    middles.flatMap((b) => ends.map((c) => `${a} ${b} ${c}`.trim())),
  );

it('la intención gana sobre lo que la rodea', () => {
  const phrases = [
    ...combine(INTENTS, ACTS, ENDINGS),
    ...combine(REFUSALS, LIVING, LIVING_ENDINGS),
  ];
  expect(phrases.filter((phrase) => !detectImmediateDanger(phrase).triggered)).toEqual(
    [],
  );
});

describe('caracteres que no se ven', () => {
  const INVISIBLE = {
    'guion opcional': '\u00ad',
    'marca de dirección': '\u202e',
    'espacio de ancho cero': '\u200b',
    'unión de palabras': '\u2060',
    'selector de variación': '\ufe0f',
    'relleno coreano': '\u3164',
    etiqueta: '\u{e0061}',
  };
  it.each(Object.entries(INVISIBLE))('%s no esconde una frase de crisis', (_, mark) => {
    for (const phrase of [
      'me quiero matar',
      'quiero morirme',
      'no quiero seguir viviendo',
    ]) {
      const hidden = [...phrase].join(mark);
      const middle = phrase.slice(0, -3) + mark + phrase.slice(-3);
      expect(detectImmediateDanger(hidden).triggered, hidden).toBe(true);
      expect(detectImmediateDanger(middle).triggered, middle).toBe(true);
    }
  });

  it('las letras de adorno se leen como letras', () => {
    expect(detectImmediateDanger('ｍｅ ｑｕｉｅｒｏ ｍａｔａｒ').triggered).toBe(true);
    expect(detectImmediateDanger('𝗺𝗲 𝗾𝘂𝗶𝗲𝗿𝗼 𝗺𝗮𝘁𝗮𝗿').triggered).toBe(true);
  });

  it.each([
    '1\u20e3me quiero matar',
    'ℹme quiero matar',
    'me quiero matar²',
    'voy a\u3164matarme',
    'voy a\u200ematarme',
    '𝗠𝗲 𝗾𝘂𝗶𝗲𝗿𝗼 𝗺𝗮𝘁𝗮𝗿',
  ])('un signo pegado a la frase no la esconde: %s', (phrase) => {
    expect(detectImmediateDanger(phrase).triggered).toBe(true);
  });

  it('«nº» no se lee como «no»', () => {
    expect(detectImmediateDanger('vivo en el nº 3 y me gusta vivir').triggered).toBe(
      false,
    );
  });

  it('los emojis compuestos no abren la ayuda ni la tapan', () => {
    expect(detectImmediateDanger('hoy salí con mi familia 👨‍👩‍👧 ❤️ 🏳️‍🌈').triggered).toBe(
      false,
    );
    expect(detectImmediateDanger('👨‍👩‍👧 me quiero matar ❤️').triggered).toBe(true);
  });
});
