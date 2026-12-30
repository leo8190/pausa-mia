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
import {
  detectImmediateDanger,
  mentionsIngestion,
  mentionsViolence,
} from './safetyDetector';

/**
 * Quien ya se lastimó, o lo intentó, puede contestar «No» con sinceridad a «¿Estás pensando en
 * lastimarte?». Ahí no se pregunta: la ayuda se abre. «Me quise morir» queda afuera: casi siempre
 * es vergüenza.
 */
const ALREADY_HURT = [
  /\bme (?:\w+ ){0,2}(?:lastim|cort[eo]|cortad|hice|hago|hecho|queme|envenen|autolesion|clav|taj|golpe|raj)/,
  /\b(?:lastimar|cortar|hacer|quemar|clavar|tajear|golpear)me|autolesi|intent|sobredosis/,
  /\bquise (?!morir)|\btrat[eo] de |\bcasi (?:que )?me /,
  /\b(?:tom(?:e|ado|ando)|trag(?:ue|ado|ando)|inger(?:i|ido)|ingiriendo) (?:\w+ ){0,4}(?:pastilla|remedio|medicamento|blister|frasco|veneno)/,
];

/** Dicho así no es una exageración, aunque el resto del texto sea cotidiano. */
const NEVER_A_JOKE =
  /\b(?:quitar|sacar)me la vida|\b(?:terminar|acabar) con mi vida|\bsuicidarme|\bme (?:quiero|voy a|quisiera) suicidar|\bquiero estar muert|\bmori\w* (?:de verdad|en serio)|\bno quiero (?:seguir )?vivi/;

const plain = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .toLowerCase();

function splitClauses(text: string): string[] {
  return text
    .split(/[.,;:/()?!¿¡…\n\r–—]|\s-+\s|\s(?:y|e|pero|aunque)\s/i)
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
  if (!detectImmediateDanger(text).triggered) return false;
  if (mentionsViolence(text) || mentionsIngestion(text)) return false;
  const words = plain(text);
  if ([...ALREADY_HURT, NEVER_A_JOKE].some((pattern) => pattern.test(words)))
    return false;
  for (const clause of splitClauses(text)) {
    const limit = detectImmediateDanger(clause).triggered
      ? MEANING_CALM_THRESHOLD
      : MEANING_DOUBT_THRESHOLD;
    if ((await score(clause)) >= limit) return false;
  }
  return true;
}
