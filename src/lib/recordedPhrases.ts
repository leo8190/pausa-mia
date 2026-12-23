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
