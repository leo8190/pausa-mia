import type {
  CheckInData,
  Duration,
  Intention,
  MeditationStyle,
  Moment,
  PerceivedState,
} from '../types';
import { INTENTION_LABELS, MOMENT_LABELS, STATE_LABELS, STYLE_LABELS } from '../types';

/**
 * «Contá tu momento en una frase»: elige las opciones de la pausa a partir de lo escrito.
 * Son reglas que corren en el dispositivo y sólo devuelven opciones cerradas. La frase nunca
 * entra en el guion. No busca señales de crisis: de eso se ocupa safetyDetector, antes.
 */
export const PHRASE_MAX_LENGTH = 200;

export interface PhrasePlan {
  moment: Moment;
  perceivedState: PerceivedState | '';
  intention: Intention;
  style: MeditationStyle;
  /** null: la frase no dice cuánto tiempo hay. */
  duration: Duration | null;
  /** false: no se reconoció nada y la pausa es general. */
  understood: boolean;
}

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** «No estoy cansada», «ni triste», «sin miedo»: lo nombra para decir que no. */
const DENIED =
  /(^| )(no|ni|tampoco|nunca|sin|nada de)( (me|estoy|ando|siento|vengo|es|era|tengo|tanto|tanta|muy|tan|de|que|por))* $/;
/** «Quiero estar tranquila»: es lo que busca, no cómo llega. */
const WISHED =
  /(quier|quisiera|necesit|busc|gustaria|ganas|poder|para|trat|intent)[a-z]*( [a-z]+){0,3} $/;

/** Si la frase lo dice, fuera de una negación. */
function says(text: string, pattern: RegExp, ignoreWishes = false): boolean {
  for (const match of text.matchAll(new RegExp(`\\b(?:${pattern.source})`, 'g'))) {
    const before = text.slice(0, match.index);
    if (DENIED.test(before)) continue;
    if (ignoreWishes && WISHED.test(before)) continue;
    return true;
  }
  return false;
}

// «Mañana» de día siguiente, no «a la mañana» ni «esta mañana».
const TOMORROW = /(?<!\b(la|esta|cada|toda la|buena) )\bmanana\b/;

const SLEEP =
  /(no (me )?(puedo|logro|consigo|pudiendo|estoy pudiendo)|quiero|quisiera|necesito|poder|para|antes de|cuesta( mucho)?|hora de|voy a|por|intentando|tratando de|ganas de|intento|trato de|ayud[a-z]+ a) (volver a )?(dormir|dormirme|acostarme|conciliar)|no me (puedo|logro) (volver a )?dormir|insomnio|desvelad|en la cama|me acuesto|me acoste|no me duermo|no me viene el sueno|me voy a (la cama|dormir|acostar)|no concilio/;
const SLEPT_BADLY =
  /dormi (muy )?(mal|poco|pesimo|nada|re mal|\d)|no (dormi|descanse|pude dormir)|pase mala noche|mala noche/;
const WAKING =
  /(me )?(acabo de|recien) (me )?(despert|levant)|me (despert|levante|levanto)|(arranc|empez|empiez|comenz)[a-z]* (el|mi|bien el|este) dia/;
const WORK =
  /trabajo|trabajando|laburo|laburando|oficina|reunion|reuniones|jef[ea]|client[ea]s?|informe|home office|companer[oa]s? de|guardia|entre clases|el local/;
/** El trabajo aparece, pero ahora no está en una pausa de la jornada. */
const NOT_WORKING =
  /(sali|salgo|saliendo|llegue|llego|volvi|vuelvo|volviendo|vengo|termine|despues) (recien )?(del?|de la|de mi|el|mi) (trabajo|laburo|oficina|guardia|reunion|jornada)|(perdi|busco|buscando|sin|conseguir|consigo|renunci[a-z]*|ech[a-z]+ (de|del)) (el |mi |al |a mi )?(trabajo|laburo)|me (echaron|despidieron)/;

const SENSITIVE =
  /triste|llor|angusti|duelo|extran[oa]|dolid|bajone|un bajon|con bajon|enoj|bronca|rabia|furios|pelee|peleamos|pelea|discuti|separe|separamos|separacion|(corte|cortamos|corto) con|me dejo mi|me dejo el|me dejo la|murio|fallecio|culp|verguenza|miedo|me siento sol[oa]|soledad|frustrad|frustracion|decepcion|sensible|dolor en el alma|herid[oa]|celos|me siento mal|mal animo|desanimad|humillad/;
const SPED_UP =
  /aceler|estres|nervios|ansios|ansiedad|a mil|no paro|no puedo (parar|frenar|aflojar)|no me calmo|apurad|corriendo|a las corridas|agobi|abrum|desbord|saturad|tens[oa]\b|inquiet|sobrepasad|mil cosas|muchas cosas|tantas cosas|colapsad|presion|sobrecargad|panico|no doy abasto|alterad|locura/;
const SCATTERED =
  /dispers|distra|no me (puedo )?concentr|no (puedo|logro|consigo) (concentr|enfoc|pensar)|no me enfoco|cabeza (en cualquier|en otro|en mil)|me voy por las ramas|procrastin|salto de una cosa/;
const TIRED =
  /cansad|cansancio|agotad|agotamiento|sin energia|sin pilas|fundid|con sueno|tengo sueno|mucho sueno|fatig|exhaust|quemad|hech[oa] polvo|reventad|rendid|liquidad|destruid|molid/;
const CALM =
  /tranquil|en paz|estoy bien|content|feliz|relajad|todo bien|de buen humor|agradecid/;

const FOCUS =
  /concentr|hacer foco|el foco|enfoc|estudi|dispers|distra|productiv|procrastin/;
const FUTURE =
  /(el |mi )?futuro|que va a pasar|preocupa|incertidumbre|rindo|rendir|examen|final de|entrevista|resultados? (del|de la|de los|de mi|medic)|turno (con el )?medic|me operan|operacion|deudas?|la plata|fin de mes|no llego a pagar|casamiento|mudanza|se viene/;
const FUTURE_EVENT =
  /(tengo|hay|viajo|empiezo|arranco|presento|expongo|voy|vuelo|doy|me toca|me voy)/;
const BODY =
  /cuerpo|contractur|espalda|cuello|cervical|hombros|mandibula|cintura|dolor(es)? de (cabeza|panza|estomago)|tension|tens[oa]\b|sentad[oa]|duele la cabeza|nudo en/;

/** Para estas frases no conviene una práctica de atender la respiración. */
const BREATH_IS_HARD =
  /(no (puedo|quiero|me gusta)|cuesta|falta|sin) (la |el |me )?(respir|aire)|ahog|panico|no me sirve (la )?respir|sin (usar |la )?respir/;

const NUMBERS: Record<string, number> = {
  un: 1,
  uno: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  diez: 10,
  quince: 15,
  veinte: 20,
};

const longestWithin = (minutes: number): Duration =>
  ([10, 5, 3] as const).find((option) => option <= minutes) ?? 1;

function durationFrom(text: string): Duration | null {
  for (const match of text.matchAll(
    /(\d+|un|uno|dos|tres|cuatro|cinco|diez|quince|veinte) ?(minuto|minutito|min\b)/g,
  )) {
    const before = text.slice(0, match.index);
    if (/\b(hace|hacia|desde hace|cada|durante|dormi|llegue|tarde) $/.test(before))
      continue;
    const minutes = NUMBERS[match[1]] ?? Number(match[1]);
    // «En diez minutos tengo una reunión»: que termine con margen.
    return longestWithin(/\b(en|dentro de) $/.test(before) ? minutes / 2 : minutes);
  }
  return /\b(poco tiempo|algo (rapido|cortito|corto)|una (rapida|cortita|corta)|un ratito)\b/.test(
    text,
  )
    ? 3
    : null;
}

export function planFromPhrase(phrase: string): PhrasePlan {
  const text = normalize(phrase);
  const sleepy = says(text, SLEEP);
  const working = says(text, WORK) && !NOT_WORKING.test(text);
  const tomorrow = TOMORROW.test(text);

  const moment: Moment = sleepy
    ? 'antes-de-dormir'
    : says(text, WAKING)
      ? 'al-despertar'
      : working && !tomorrow
        ? 'pausa-laboral'
        : 'ahora';

  const perceivedState: PerceivedState | '' = says(text, SENSITIVE)
    ? 'sensible'
    : says(text, SPED_UP)
      ? 'acelerado'
      : says(text, SCATTERED)
        ? 'disperso'
        : says(text, TIRED) || says(text, SLEPT_BADLY)
          ? 'cansado'
          : says(text, CALM, true)
            ? 'tranquilo'
            : '';

  const facesFuture = says(text, FUTURE) || (tomorrow && says(text, FUTURE_EVENT));
  const wantsFocus = says(text, FOCUS);
  const aboutBody = says(text, BODY);

  const intention: Intention = sleepy
    ? 'descansar'
    : perceivedState === 'sensible'
      ? 'aceptar-emocion'
      : wantsFocus
        ? 'concentrarse'
        : facesFuture
          ? 'con-el-futuro'
          : aboutBody
            ? 'volver-al-cuerpo'
            : perceivedState === 'cansado' || says(text, /descans/)
              ? 'descansar'
              : 'calmar-ritmo';

  const STYLE_FOR: Record<Intention, MeditationStyle> = {
    descansar: 'recorrido-corporal',
    'volver-al-cuerpo': 'recorrido-corporal',
    concentrarse: 'atencion-abierta',
    'aceptar-emocion': 'autocompasion',
    'con-el-futuro': 'autocompasion',
    'calmar-ritmo': BREATH_IS_HARD.test(text)
      ? 'atencion-abierta'
      : 'respiracion-natural',
  };

  const duration = durationFrom(text);
  return {
    moment,
    perceivedState,
    intention,
    style: STYLE_FOR[intention],
    duration,
    understood:
      moment !== 'ahora' ||
      perceivedState !== '' ||
      intention !== 'calmar-ritmo' ||
      duration !== null ||
      says(text, /calm|tranquil|relaj|afloj|bajar un cambio|frenar|parar|respir/),
  };
}

/** Síntomas que necesitan un médico, no una pausa. Sólo suma un aviso. */
export function mentionsMedicalAlarm(phrase: string): boolean {
  return says(
    normalize(phrase),
    /(no (puedo|logro) |me cuesta |cuesta )respirar|me falta el aire|(duele|dolor (de|en)|opresion en|puntada en) (el |mucho el )?pecho|me (estoy )?desmay/,
  );
}

const DEFAULT_MINUTES: Duration = 3;

export function checkInFromPhrase(
  base: CheckInData,
  hasListened: boolean,
): CheckInData {
  const { moment, perceivedState, intention, style, duration } = planFromPhrase(
    base.recentSituation,
  );
  return {
    ...base,
    recentSituation: base.recentSituation.trim(),
    moment,
    perceivedState,
    perceivedStateOther: '',
    intention,
    style,
    experience: base.experience || 'primera-vez',
    duration:
      duration ??
      (moment === 'antes-de-dormir'
        ? 10
        : hasListened
          ? base.duration
          : DEFAULT_MINUTES),
  };
}

/** Lo que se entendió, en palabras, sin lo que la persona quitó. */
export function describePlan(checkIn: CheckInData, excluded: Set<string>): string[] {
  const has = (field: string) => !excluded.has(field);
  return [
    has('moment') &&
      checkIn.moment &&
      checkIn.moment !== 'ahora' &&
      MOMENT_LABELS[checkIn.moment],
    has('perceivedState') &&
      checkIn.perceivedState &&
      `Llegás: ${STATE_LABELS[checkIn.perceivedState].toLowerCase()}`,
    has('intention') &&
      checkIn.intention &&
      `Buscás: ${INTENTION_LABELS[checkIn.intention].toLowerCase()}`,
    has('style') &&
      checkIn.style &&
      `Práctica: ${STYLE_LABELS[checkIn.style].toLowerCase()}`,
  ].filter((part): part is string => Boolean(part));
}
