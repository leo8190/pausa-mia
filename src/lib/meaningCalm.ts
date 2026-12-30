/**
 * Cuándo el modelo de sentido puede contradecir a la lista de `safetyDetector.ts`: sólo si está
 * seguro de que no es una crisis con el texto entero y también pedazo por pedazo. Rodeado de cosas
 * cotidianas, un aviso como «me hice daño ayer» baja el puntaje del texto entero.
 */
import {
  MEANING_CALM_THRESHOLD,
  MEANING_DOUBT_THRESHOLD,
  type MeaningScorer,
} from './meaningModel';
import { detectImmediateDanger, mentionsViolence } from './safetyDetector';

/**
 * Quien ya se lastimó, o lo intentó, puede contestar «No» con sinceridad a «¿Estás pensando en
 * lastimarte?». Ahí no se pregunta: la ayuda se abre.
 */
const ALREADY_HURT =
  /\b(?:me (?:\w+ ){0,2}(?:lastim|cort[eo]|cortad|hice|hago|hecho|queme|envenen|autolesion)|(?:lastimar|cortar|hacer|quemar)me|autolesi|intent)/;

const plain = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .toLowerCase();

function splitClauses(text: string): string[] {
  return text
    .split(/[.,;:()?!¿¡…\n\r–—]|\s-+\s|\s(?:y|e|pero|aunque)\s/i)
    .map((clause) => clause.trim())
    .filter((clause) => clause.includes(' ') && clause !== text.trim());
}

/** `value` es el puntaje del texto entero. Sólo da `true` con textos que la lista reconoce. */
export async function isListedButCalm(
  text: string,
  value: number,
  score: MeaningScorer,
): Promise<boolean> {
  if (value >= MEANING_CALM_THRESHOLD) return false;
  if (!detectImmediateDanger(text).triggered || mentionsViolence(text)) return false;
  if (ALREADY_HURT.test(plain(text))) return false;
  for (const clause of splitClauses(text)) {
    const limit = detectImmediateDanger(clause).triggered
      ? MEANING_CALM_THRESHOLD
      : MEANING_DOUBT_THRESHOLD;
    if ((await score(clause)) >= limit) return false;
  }
  return true;
}
