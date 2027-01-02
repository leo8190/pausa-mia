import {
  ANTES_DE_ESTUDIAR,
  COLLECTIONS,
  RAPIDA_1_MIN,
  collectionCheckInFields,
  type CollectionCheckInFields,
  type CollectionPreset,
} from './collections';

/**
 * Regalar una pausa: un enlace que abre la portada con una pausa ya elegida.
 *
 * El enlace sólo lleva un nombre de esta lista cerrada y la fuente «shared», que el
 * contador ya conoce. Nunca lleva quién lo manda ni nada escrito por la persona.
 */
const SITE_URL = 'https://leo8190.github.io/pausa-mia/';
const GIFT_PARAM = 'pausa';

const PRESETS = [RAPIDA_1_MIN, ...COLLECTIONS, ANTES_DE_ESTUDIAR];

/** Nombres neutros: el enlace se lee en un chat y no debería opinar sobre nadie. */
const GIFT_NAMES: Record<string, string> = {
  'rapida-1': 'un-minuto',
  ansiedad: 'respirar',
  sueno: 'dormir',
  foco: 'foco',
  principiantes: 'primera',
  futuro: 'futuro',
  cuerpo: 'cuerpo',
  manana: 'empezar-el-dia',
  estudio: 'estudiar',
};

const DEFAULT_GIFT = COLLECTIONS.find((preset) => preset.id === 'principiantes')!;

export function giftFromSearch(search: string): CollectionPreset | null {
  const name = new URLSearchParams(search).get(GIFT_PARAM);
  if (!name) return null;
  return PRESETS.find((preset) => GIFT_NAMES[preset.id] === name) ?? null;
}

/**
 * La pausa que se regala: la recién escuchada si es una de la portada. Una armada a
 * medida no se comparte, porque sus opciones cuentan algo de quien la hizo.
 */
export function giftFor(checkIn: CollectionCheckInFields): CollectionPreset {
  const chosen = JSON.stringify(collectionCheckInFields(checkIn));
  return (
    PRESETS.find(
      (preset) => JSON.stringify(collectionCheckInFields(preset)) === chosen,
    ) ?? DEFAULT_GIFT
  );
}

const GIFT_SOURCES = ['shared', 'whatsapp'];

/**
 * Las guías, los videos y otros canales abren una pausa elegida, pero nadie la regaló.
 * Sin fuente, o de una persona a otra, sigue siendo un regalo.
 */
export function isPersonalGift(search: string): boolean {
  const source = new URLSearchParams(search).get('pm_source');
  return source === null || GIFT_SOURCES.includes(source);
}

export function giftUrl(preset: CollectionPreset): string {
  return `${SITE_URL}?${GIFT_PARAM}=${GIFT_NAMES[preset.id]}&pm_source=shared`;
}

export function giftMinutes(preset: CollectionPreset): string {
  return preset.duration === 1 ? '1 minuto' : `${preset.duration} minutos`;
}

export function giftText(preset: CollectionPreset): string {
  return `Te regalo una pausa de ${giftMinutes(preset)}: «${preset.title}». Tocás y empieza, gratis y sin cuenta.`;
}

/** Al salir de la portada el regalo ya cumplió: recargar o empezar otra no lo repite. */
export function removeGiftFromAddress(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(GIFT_PARAM)) return;
  url.searchParams.delete(GIFT_PARAM);
  window.history.replaceState(window.history.state, '', url);
}
