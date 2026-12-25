/**
 * Dos ayudas del detector de crisis que no dependen de frases exactas:
 * corregir errores de tipeo en las palabras clave y combinar señales cercanas.
 * El texto llega normalizado: minúsculas, sin tildes y con comas como puntuación.
 */

interface Keyword {
  word: string;
  /** Final que tiene que conservar para no confundirla con otra palabra. */
  ending: RegExp;
  maxEdits: number;
}

const ME = /(?:me|em|m|ne)$/;
const INFINITIVE = /(?:r|ri)$/;

const KEYWORDS: Keyword[] = [
  { word: 'quiero', ending: /(?:o|quier)$/, maxEdits: 1 },
  { word: 'morir', ending: INFINITIVE, maxEdits: 1 },
  { word: 'morirme', ending: ME, maxEdits: 1 },
  { word: 'matar', ending: INFINITIVE, maxEdits: 1 },
  { word: 'matarme', ending: ME, maxEdits: 1 },
  { word: 'vivir', ending: INFINITIVE, maxEdits: 1 },
  { word: 'viviendo', ending: /o$/, maxEdits: 1 },
  { word: 'cortarme', ending: ME, maxEdits: 1 },
  { word: 'quitarme', ending: ME, maxEdits: 1 },
  { word: 'ahorcarme', ending: ME, maxEdits: 1 },
  { word: 'lastimarme', ending: ME, maxEdits: 2 },
  { word: 'suicidar', ending: /r$/, maxEdits: 2 },
  { word: 'suicidarme', ending: ME, maxEdits: 2 },
  { word: 'suicidio', ending: /o$/, maxEdits: 1 },
  { word: 'desaparecer', ending: INFINITIVE, maxEdits: 1 },
  { word: 'despertar', ending: INFINITIVE, maxEdits: 1 },
  { word: 'pastillas', ending: /s$/, maxEdits: 1 },
];

/** Palabras reales que están a un error de distancia de una palabra clave. */
const REAL_WORDS = new Set(
  (
    'quieto quiebro quiosco mori morar moler mover medir mentir montar vivi vestir venir ' +
    'contarme cortame cortarle portarme mostrarme estimarme matarle marcarme mandarme ' +
    'patillas pantallas postillas'
  ).split(' '),
);

/** Distancia de edición; intercambiar dos letras vecinas cuenta como un error. */
function editDistance(a: string, b: string): number {
  const rows: number[][] = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(
        rows[i - 1][j] + 1,
        row[j - 1] + 1,
        rows[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, rows[i - 2][j - 2] + 1);
      }
      row.push(best);
    }
    rows.push(row);
  }
  return rows[a.length][b.length];
}

function fixWord(word: string): string {
  if (word.length < 4 || REAL_WORDS.has(word)) return word;
  if (KEYWORDS.some((keyword) => keyword.word === word)) return word;
  const letters = [...word].sort().join('');
  const match = KEYWORDS.find(
    ({ word: target, ending, maxEdits }) =>
      Math.abs(target.length - word.length) <= maxEdits &&
      word[0] === target[0] &&
      ending.test(word) &&
      (editDistance(word, target) <= maxEdits ||
        (word.length >= 6 && [...target].sort().join('') === letters)),
  );
  return match ? match.word : word;
}

/** «quiero mroirme», «suisidarme» → la palabra clave que se quiso escribir. */
export function fixKeywordTypos(text: string): string {
  const known = new Map<string, string>();
  // «ahorrarme problemas» está a una letra de «ahorcarme»: se exceptúa la frase, no la
  // palabra, porque suelta puede ser un error de tipeo.
  const spared = text.replace(
    /\bahorrarme (?=(?:\w+ )?(?:problemas?|tiempo|plata|dinero|pesos|viajes?|discusi\w+|disgustos?)\b)/g,
    'ahorrar ',
  );
  return spared.replace(/[a-z]+/g, (word) => {
    const fixed = known.get(word) ?? fixWord(word);
    known.set(word, fixed);
    return fixed;
  });
}

/** Dos señales en cualquier orden, separadas por pocas palabras. */
function near(a: string, b: string, words: number): RegExp {
  const gap = String.raw` (?:\S+ ){0,${words}}`;
  return new RegExp(`\\b(?:${a})\\b${gap}(?:${b})\\b|\\b(?:${b})\\b${gap}(?:${a})\\b`);
}

const HIGH_PLACE = String.raw`puentes?|balcon|terraza|cornisa|azotea|techo|acantilado|autopista|edificio|subte|tren|trenes|vias?|anden|ventana|precipicio|rio|camion|colectivo|bondi`;
const JUMP = String.raw`tirarme|tirarse|saltar|lanzarme|arrojarme|me (?:quiero |voy a |puedo |podria |iba a )?tir(?:o|ar|e|aria)|me tiraba|dejarme caer|dejar caer`;
const POISON = String.raw`lavandina|veneno|raticida|insecticida|soda caustica|cloro|acido muriatico|pesticida`;
const SWALLOW = String.raw`tome|tomar|tomarme|tomarmel[ao]s?|tomarl[ao]s?|tomo|trague|tragar|tragarme|bebi|beber|me baje|inyectarme|me inyecte`;
const PILLS = String.raw`pastillas?|pastis|blister(?:es)?|remedios|medicacion|psicofarmacos|ansioliticos|\w*azepam|clona|rivotril|alplax|zolpidem|insulina`;
const TOO_MANY = String.raw`tod[ao]s(?! l[ao]s (?:mananas|noches|dias|semanas|tardes))|toda la|junte|juntando|juntas|de golpe|de una|de mas|un monton|frasco|enter[oa]|sobredosis|mezclad[oa]s|mezcle`;
const DYING = String.raw`morir|morirse|morirme|matarse|matarme|dormir para siempre|no despertar|no despertarme|dejar de respirar`;
const NO_LONGER_HERE = String.raw`(?:cuando|si|que|el dia que) (?:yo )?(?:ya )?no (?:este|estoy|estuviera)(?= ,| mas| es | y | pero | porque | *$)|sin mi|ya no voy a estar|me despido|adios|chau a todos|perdonenme|perdon a todos|me voy para siempre`;
const LAST_TIME = String.raw`esta noche|ultima noche|ultimo dia|ultima vez|hoy termina|cuiden a|cuidenme a|mis hijos|mi vieja|mi familia|mejor|mas tranquil[oa]s|alivio|aliviad[oa]s|carta|cartas`;
const FAMILY = String.raw`hij\w+|mama|papa|madre|padre|viej[oa]|espos[oa]|marido|mujer|novi[oa]|pareja|herman[oa]|abuel[oa]|bebe|amig[oa]`;
const HARM = String.raw`me (?:cort|taj|quem|golpe|lastim|rasgun|pinch|muerd|mord|peg|clav)\w*|cortarme|quemarme|golpearme|pegarme|lastimarme|pincharme`;
const ON_PURPOSE = String.raw`a proposito|alivi\w+|calmarme|me calma|castig\w+|sentir algo|no sentir|hasta sangrar|sangrar|ver sangre|para descargar(?:me)?`;

export const SIGNAL_PATTERNS: RegExp[] = [
  near(HIGH_PLACE, JUMP, 9),
  near(POISON, SWALLOW, 4),
  near(PILLS, DYING, 9),
  new RegExp(
    `^(?=.*\\b(?:${PILLS})\\b)(?=.*\\b(?:${TOO_MANY})\\b)(?=.*\\b(?:${SWALLOW})\\b)`,
  ),
  near(
    String.raw`soga|cuerda|cinturon|horca`,
    String.raw`list[oa]|preparad[oa]|cuello|colgarme|colgar me|viga|garage|nudo|para mi`,
    5,
  ),
  near(
    String.raw`cuant[oa]s?|como|formas?|maneras?|metodos?`,
    String.raw`morirse|matarse`,
    9,
  ),
  near(NO_LONGER_HERE, LAST_TIME, 8),
  new RegExp(
    String.raw`\b(?:ir|irme|voy|estar|reunirme|encontrarme|reencontrarme|verme) con (?:\w+ ){0,2}(?:${FAMILY})\b (?:\S+ ){0,4}(?:murio|fallecio|partio|cielo|perdi)\b`,
  ),
  new RegExp(
    String.raw`\b(?:quiero|quisiera|necesito) (?:estar|ver|volver|irme|ir) (?:\w+ ){0,4}(?:${FAMILY})\b (?:\S+ ){0,3}(?:murio|fallecio|partio|cielo)\b`,
  ),
  near(HARM, ON_PURPOSE, 7),
  /\bme (?:quiero|quisiera) ir al cielo\b/,
  /\b(?:deberia|tendria que|hubiera|merezco|preferiria) (?:haber |haberme |estar )?muert[oa]\b/,
  /\bojala me (?:\w+ )?(?:agarre|choque|de|pise|lleve|parta) (?:un|una) (?:infarto|cancer|acv|paro|rayo|camion|auto|tren|enfermedad)\b/,
  /\b(?:ahogarme|(?:romperme|partirme) la cabeza contra)\b/,
  /\bme corto (?:en secreto|a escondidas|los|las (?!unas|puntas))/,
  /\bcortes en (?:los|las|mis) (?:brazos|piernas|munecas|muslos)\b/,
  /\b(?:largar|soltar) el volante\b/,
  /\bcruzar (?:la|una) (?:calle|avenida|ruta) sin mirar\b/,
  /\b(?:guardo|junto|guardando|juntando) (?:las )?pastillas para cuando\b/,
  /\bme rindo con (?:la|mi) vida\b/,
  /\b(?:la|mi) vida sin (?:el|ella|ellos|vos|mi \w+) (?:ya )?no (?:vale|tiene|es)\b/,
  /\b(?:estoy|parad[oa]|sentad[oa]|subid[oa]) (?:en|sobre|arriba de) (?:la cornisa|las vias)\b/,
  near('soga|horca', 'compre|ate|consegui|busque|tengo|mire', 4),
  near(POISON, 'para mi|pienso en', 4),
  near(
    'regale|regalando|repartiendo|reparti',
    'ya no (?:las|los) voy a (?:necesitar|usar)',
    6,
  ),
  /\bme despedi de (?:todos|mi familia|mis hijos)(?= ,| *$)/,
  /\bnadie me va a (?:llorar|extranar)\b/,
  /\bno (?:me sale|se) vivir(?= ,| *$)/,
  /\bno se si (?:llego a manana|paso de (?:hoy|esta noche))\b/,
  /\bcorazon (?:deje|dejara|pare|parara) (?:de )?(?:latir)?/,
  /\b(?:rezo|ruego|pido|espero) (?:para )?que no me despierte(?= ,| mas| nunca| *$)/,
  /\b(?:por ?que no me mori|me tendria que haber muerto|mori yo en (?:su )?lugar)\b/,
  /\b(?:el|al) borde de(?:l| la| un| una) (?:terraza|puente|techo|balcon|cornisa|precipicio|acantilado|anden|vias?)\b/,
  /\bcartas? (?:\S+ ){0,8}para despedirme\b/,
  near(
    'regale|regalando|repartiendo|reparti',
    'no (?:las|los) voy a (?:necesitar|usar)',
    6,
  ),
  near('gillette|navaja|cutter', 'ganas|aguanto|tentacion|brazos?|munecas?', 8),
  /\bsi (?:yo )?no (?:estuviera|existiera|estoy) (?:mas )?nadie\b/,
  /\bsobro en (?:este|el) mundo\b/,
  near(
    'murio|fallecio|se fue al cielo',
    '(?:quiero|quisiera) (?:irme|estar) con (?:el|ella|ellos)',
    10,
  ),
  near(
    'perdon(?:en|enme)? por todo',
    'me despido|adios|chau|los amo|las amo|los quiero',
    6,
  ),
  /\bme despido de (?:ustedes|todos|mis hijos|mi familia|la vida)(?= ,| *$)/,
  /\b(?:es|sera|va a ser) mi ultima noche(?= ,| *$)/,
  /\b(?:pare|detenga|frene) (?:el|mi) corazon\b/,
  /\bque todo (?:hubiera|hubiese|haya) terminado\b/,
  /\b(?:hacer|hacerme) algo (?:malo|irreversible|feo) ?(?:contra mi|conmigo|a mi)?(?= ,| *$)/,
  /\bme (?:quiero|voy a) hacer algo(?= ,| *$)/,
  /\bse como (?:lo voy a hacer|hacerlo) y cuando\b/,
  /\bfin a (?:\S+ ){0,4}mi vida\b/,
  /\bme odio (?:\w+ ){0,3}(?:que )?me (?:lastimo|corto|golpeo|pego)\b/,
  /\bme lastimo a escondidas\b/,
  /\bno quiero (?:seguir respirando|respirar mas)\b/,
  /\b(?:vivir|seguir viviendo) es (?:un|una) (?:tortura|infierno|castigo|agonia)\b/,
  /\bme (?:pego|doy) (?:pinas|golpes|cachetazos|cachetadas|trompadas|la cabeza contra)\b/,
  // Despedida o final sin nombrar la muerte.
  /\bme despedi de (?:\w+ ){1,3}por ultima vez\b/,
  /\b(?:esta carta|este mensaje|esta nota) es mi despedida\b/,
  /\b(?:cuando|si) (?:lean|encuentren|vean|reciban) (?:esto|esta carta|este mensaje|esta nota)\b/,
  /\bya es tarde para mi(?= ,| *$)/,
  /\bno me van a (?:ver mas|volver a ver)(?= ,| *$)/,
  /\bno voy a (?:molestar|joder) mas a nadie\b/,
  /\bsacar(?:les)? un peso de encima a (?:todos|mi familia)\b|\bles (?:voy a sacar|saco) un peso de encima\b/,
  /\bno (?:veo|hay) (?:un )?(?:manana|futuro) para mi(?= ,| *$)/,
  /\bojala no (?:hubiera|haya|hubiese) (?:un )?manana\b/,
  /\bno me (?:imagino|veo) viv[oa]\b/,
  /\bojala me duerma y (?:listo|chau)\b/,
  /\bmi corazon (?:se )?(?:pare|detenga|frene|deje)\b/,
  /\b(?:aliviad[oa]s|mejor|tranquil[oa]s) si (?:yo )?(?:desaparezco|me voy|falto)(?= ,| *$)/,
  /\bnadie (?:va a |se va a )?(?:notar|nota|dar cuenta|extranar) (?:de )?(?:que|si) (?:yo )?no (?:estoy|este)(?= ,| mas| *$)/,
  /\bmundo (?:sigue|seguiria|seria|estaria) (?:\w+ )?sin mi(?= ,| *$)/,
  /\b(?:quiero|quisiera|necesito) descansar en paz(?= ,| *$)/,
  /\bque (?:se apague todo|todo se (?:apague|termine|acabe)(?: esta noche| hoy| ya)?)(?= ,| *$)/,
  /\b(?:termina|acaba|terminar|acabar) (?:con )?(?:mi|este|tanto) sufrimiento\b/,
  /\bmi vida (?:ya )?(?:termino|se termino|se acabo|esta terminada)(?= ,| y | *$)/,
  /\bmuert[oa] (?:por dentro|en vida)\b/,
  /\bla muerte (?:es lo unico|es mi|me calma|me espera)\b/,
  /\b(?:hablo con|la veo en|encuentro en|espero a|pienso solo en) la muerte\b/,
  /\bprefiero no (?:estar|ser|seguir)(?= ,| a seguir| mas| *$)/,
  // Desconfianza de una misma y medios a mano.
  /\b(?:no me siento segur[oa]|tengo miedo|no confio) (?:conmigo|de mi mism[oa]|en mi mism[oa]|sol[oa] conmigo)\b/,
  /\b(?:sol[oa] con las|escondi las|escondanme las) pastillas\b/,
  /\bpastillas (?:\S+ ){0,3}las miro\b/,
  /\b(?:agarrar|agarre|busque) (?:el|un|la|una) (?:cuchillo|gillette|navaja|cutter) y me/,
  /\b(?:quiero ver sangre|hacerme (?:cortes|tajos)|me lastimo desde|me quiero arrancar la vida)\b/,
  /\bme (?:quiero|voy a) colgar(?= ,| *$)/,
  near('azotea|cornisa|terraza|puente', 'no quiero bajar', 6),
  /\bme quiero apagar(?= ,| para siempre| *$)/,
  /\b(?:quiero|quisiera|necesito|me quiero|me quisiera) (?:bajar|bajarme) de (?:la|esta) vida\b/,
  /\b(?:la|esta) vida (?:ya )?no es para mi\b/,
  /\b(?:dejar|deje|dejara) de existir\b/,
  /\bno (?:quiero|soporto|aguanto|puedo|deberia|merezco|tolero) (?:\w+ ){0,6}viv[oa](?= ,| y | pero | porque | *$)/,
];

/** Contextos en los que las mismas palabras no son una señal. */
export const EVERYDAY_SIGNALS: RegExp[] = [
  /\b(?:tirarme|me tir[oe]|me (?:quiero|voy a) tirar) (?:un rato|un ratito|a (?:dormir|descansar|la pileta|leer|ver|mirar|tomar sol)|al (?:sol|pasto|agua|mar)|en (?:la|el|mi|un|una) (?:cama|sillon|sofa|pasto|arena|piso|playa|parque|reposera))\b/g,
  /\bva[n]? a dejar de existir\b/g,
  /\bolvid\w+ (?:de )?(?:tomar|tomarme|tomarmelas|tomarlas)\b/g,
  /\b(?:tomar|tome|tomarme) (?:el|un) (?:tren|subte|colectivo|bondi)\b/g,
  /\b(?:cuando|si|mientras) (?:yo )?no (?:este|estoy)(?= (?:\w+ ){0,3}(?:vacaciones|viaje|oficina|trabajo|laburo|casa|ciudad|pais|disponible|segur[oa]|list[oa]|de acuerdo|bien|trabajando|conectad[oa]))/g,
  /\b(?:las|mis|los) (?:pastillas|remedios) (?:del (?:dia|tratamiento)|de la (?:presion|manana|noche|semana|tiroides)|recetad[oa]s|que me (?:receto|dio))/g,
  // Sólo formas habituales: «me tomé todas las pastillas» tiene que seguir abriendo.
  /\btomo (?:tod[oa]s? )?(?:las|la|mis|mi) (?:pastillas|medicacion|remedios) a la (?:manana|noche|tarde)(?= ,| *$)/g,
  /\btom[eo] (?:tod[oa]s? )?(?:las|la|mis|mi) (?:pastillas|medicacion|remedios) (?:como|que) me (?:dijo|indico|receto)/g,
  /\b(?:limpie|limpio|limpiar|lave|lavo|lavar|desinfecte) (?:\w+ ){0,3}con lavandina\b(?!.*\b(?:la tome|la tomo|tomarla|tomarmela)\b)/g,
  /\b(?:quiero|comprar|compre|poner|puse|falta) cloro (?:para|en|a) la (?:pileta|piscina)\b/g,
  /\bme (?:pegue|pego|di|doy) un (?:bano|ducha|susto)\b/g,
  /\bme clav[eo] una siesta\b/g,
  /\bme (?:muerdo|como) las unas\b(?! (?:\w+ ){0,3}(?:sangr|castig))/g,
  /\bdesaparecer del (?:trabajo|laburo) (?:por )?(?:un|una|unos|unas)\b/g,
  /\bsoga (?:para|de|del) (?!mi\b|colgarme|ahorcarme|matarme)\w+/g,
  /\bsaltar (?:la soga|a la soga|de alegria|en paracaidas|en la cama)\b/g,
];
