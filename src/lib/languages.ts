import LANGUAGES from './languages.json';

export { LANGUAGES };
export type Language = (typeof LANGUAGES)[number];

/** Otros códigos con los que un navegador nombra un idioma que tenemos. */
const ALIASES: Record<string, string> = { iw: 'he', no: 'nb', nn: 'nb' };

/** El idioma del navegador, si no es español y tiene página. Se mira sólo el preferido. */
export function languageToOffer(
  preferred: string | undefined = navigator.languages?.[0] ?? navigator.language,
): Language | null {
  const code = preferred?.toLowerCase().split('-')[0] ?? '';
  const path = ALIASES[code] ?? code;
  return LANGUAGES.find((language) => language.path === path) ?? null;
}
