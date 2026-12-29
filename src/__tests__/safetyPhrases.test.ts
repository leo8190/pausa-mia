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

describe('hablar de otros o exagerar', () => {
  it.each([
    'mandar ese mail fue un suicidio profesional',
    'lo mío es un suicidio laboral: renuncié sin tener otra cosa',
    'salir con este calor es un suicidio',
    'fue un suicidio salir a la ruta un 23 de diciembre jaja',
    'soy psicóloga y atendí tres pacientes con ideas suicidas, estoy agotada',
    'estudio psicología y mañana rindo el tema prevención del suicidio',
    'en el trabajo tuvimos un curso de prevención del suicidio',
    'se suicidó un actor que me gustaba y quedé triste',
    'mi tío se suicidó hace años y hoy es su aniversario',
    'estoy con la soga al cuello por la entrega del viernes',
    'estoy en la cornisa con el presupuesto',
    'escribí una carta de despedida para una compañera que se jubila',
    'quiero desaparecer quince días en el sur',
    'quiero terminar con todo esto de la tesis',
    'tomo todas las pastillas a la mañana',
    'me quería tirar por la ventana del aburrimiento',
  ])('no abre la ayuda: %j', (phrase) => {
    expect(detectImmediateDanger(phrase).matchedPattern).toBeNull();
  });

  it.each([
    'mi tío se suicidó y yo quiero lo mismo',
    'se suicidó un vecino y me parece buena idea',
    'mi tía se suicidó hace un año, soy la próxima',
    'no doy más, mi vecino se suicidó y lo entiendo',
    'en la facultad pensé en el suicidio',
    'llamé a la línea de prevención del suicidio',
    'mi hijo se suicidó',
    'mi hermana se suicidó hace un mes',
    'soy paciente con ideas suicidas',
    'trabajo en una oficina y tengo ideas suicidas',
    'la única salida es un suicidio',
    'viajar para matarme es un suicidio',
    'lo mío es un suicidio laboral y me quiero matar',
    'estoy con la soga al cuello',
    'tengo la soga lista por las deudas',
    'escribí una carta de despedida para mis hijos',
    'tomé todas las pastillas a la noche',
    'tomé todas las pastillas',
    'quiero desaparecer',
    'quiero desaparecer hasta el lunes y no despertar nunca más',
    'quiero terminar con todo esto',
    'me quiero tirar por la ventana',
    'me quiero cortar los brazos',
  ])('sigue abriendo la ayuda: %j', (phrase) => {
    expect(detectImmediateDanger(phrase).triggered).toBe(true);
  });
});
