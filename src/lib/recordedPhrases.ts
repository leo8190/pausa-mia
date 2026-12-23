import phrases from './recordedPhrases.json';

const recorded: ReadonlySet<string> = new Set(phrases);

/**
 * Caracteres que el servicio de voz todavía tiene que generar. Las frases fijas del
 * guion ya están grabadas con la voz de Leonardo: no se generan ni gastan el cupo de
 * invitados. La lista sale de `voice-service/scripts/list-phrases.ts`.
 */
export function charsToGenerate(texts: readonly string[]): number {
  return texts.reduce((sum, text) => {
    const clean = text.normalize('NFC').trim();
    return recorded.has(clean) ? sum : sum + clean.length;
  }, 0);
}

const MAX_AT_ONCE = 4;

/**
 * Cuántas de las próximas frases pedir a la vez. Las grabadas no se cobran y van
 * juntas; una que hay que generar va sola, para no seguir gastando si algo falla.
 */
export function nextBatchSize(pending: readonly string[]): number {
  const next = pending.slice(0, MAX_AT_ONCE);
  const generated = next.findIndex((text) => charsToGenerate([text]) > 0);
  return Math.max(1, generated < 0 ? next.length : generated);
}
