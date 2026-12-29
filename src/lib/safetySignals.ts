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
    'patillas pantallas postillas ahorrarme'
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
  return text.replace(/[a-z]+/g, (word) => {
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
  /\bsoga (?:para|de|del) (?!mi\b|colgarme|ahorcarme|matarme)\w+/g,
  /\bsaltar (?:la soga|a la soga|de alegria|en paracaidas|en la cama)\b/g,
  /\bdesaparecer (?:(?:cuatro|cinco|seis|diez|quince|veinte|unos|\d+) dias|(?:un|dos|tres) mes(?:es)?|(?:del|de la) (?:trabajo|laburo|oficina|facu|facultad) (?:por )?(?:un|una|unos|dos)|hasta (?:el |la |las )?(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo|finde|semana que viene|marzo|vacaciones))\b(?!.*\b(?:despert\w*|vivir|volver|nunca|siempre|nadie|existir|sin mi|vida|mundo)\b)/g,
  /\b(?:acabar|terminar) con todo (?:esto|eso|lo) del? (?:(?:el|la|los|las|mi) )?(?:tesis|obra|papeles|papeleo|mudanza|casamiento|parciales|finales|facu|facultad|tramites?|reforma|auditoria|balance|proyecto|cierre)\b/g,
  /\bme (?:pegue|pego|di|doy) (?:un|una) (?:bano|ducha|duchazo|siesta|panzada)\b/g,
  /\bme clav\w+ (?:un|una|dos) (?:siestas?|helados?|series?|capitulos?|pelis?|peliculas?|pizzas?|milanesas?|empanadas?|mates?|cafes?)\b/g,
  /\bme (?:quiero|queria|quise|tiraria|iba a) (?:tirar )?por la ventana (?:del?|de la) (?:aburrimiento|embole|calor|sueno|hambre)\b/g,
  /\bme muerdo las unas\b(?! hasta)/g,
  /\bno me voy a morir (?:de (?:esto|eso|nada)|por (?:un|una|el|la|esto|eso))\b/g,
  /\bmorirse de (?:frio|calor|hambre|sed|sueno|risa|verguenza|aburrimiento|miedo)\b/g,
  /\btomo tod[ao]s? l[ao]s? (?:pastillas|medicacion|remedios) (?:a la manana|con el desayuno|como me (?:dijo|indico))\b/g,
  /\btome tod[ao]s? l[ao]s? (?:pastillas|medicacion|remedios) como me (?:dijo|indico) (?:el|la) (?:medic[oa]|doctor[a]?|psiquiatra|cardiolog[oa])\b/g,
  /\bme mato (?:este|ese|el|tu) (?:meme|chiste|video|audio|final|comentario|sticker)\b/g,
];

/**
 * Si el texto dice algo de esto, ninguna de las excepciones de abajo se aplica: quien
 * cuenta la muerte de otro o usa «suicidio» como exageración puede estar hablando de sí.
 */
const ABOUT_ONESELF =
  /\b(?:lo mismo|igual que|como (?:el|ella|ellos)|yo|a mi|tambien me|mi turno|me toca|(?:el|la) proxim[oa]|idea|hizo bien|coraje|no (?:doy|puedo|aguanto|soporto) mas|entiendo|comprendo|envidi\w+|admiro|valiente|pienso|pense|pensando|pensar|pensamientos|ideas de|quiero|quisiera|queria|necesito|deseo|ganas|gustaria|ojala|tentacion|tienta|hacerlo|lo hago|lo haria|imitar\w*|seguirl[oa]|descans\w+|en paz|alivio|salida|solucion|sin mi|estoy sol[oa]|no se (?:como|si)|morir\w*|matar\w*|cortar\w*|lastimar\w*|(?:mi|la|esta) vida|(?:tuve|hice|intente|sobrevivi)|mi (?:intento|suicidio)|me (?:quede|dejo) sol[oa])\b/;

const NOT_ONESELF = String.raw`(?!(?:me|mi|yo|unica|unico|queda|queria)\b)\w+ `;
const STUDY = String.raw`(?:curso|charla|taller|jornada|capacitacion|congreso|seminario|materia|clase|vimos|dieron|rendi|rindo|estudio|hablaron|hablamos|trabajo es|trabajo en|trabaj[eo] (?:en|de|como))`;
const STUDY_FILLER = String.raw`(?:(?:es|en|un|una|la|el|los|las|del|de|sobre|que|hacer|ante|linea|centro|primeros|auxilios|prevencion|psicologia|sociologia|escuela|colegio|facultad|facu|vimos|hoy|ayer|nos|dieron|hablaron|hablamos|tema|me toco|toco|y hoy|intento) ){0,9}`;
const FAR_PERSON = String.raw`(?:tio|tia|vecin[oa]|actor|actriz|cantante|music[oa]|famos[oa]|jugador\w*|escritor\w*|conocid[oa]|profe\w*|(?:companer|alumn|amig|paciente|conocid)\w* de (?:mi|un|una|mis|el|la) \w+)`;

/** Excepciones que sólo valen si el resto del texto no habla de la propia persona. */
const EVERYDAY_IF_ABOUT_OTHERS: RegExp[] = [
  // «Suicidio» como exageración.
  /\bsuicidio (?:profesional|laboral|financiero|economico|politico|comercial|empresarial|deportivo|futbolistico|academico)\b/g,
  /\b(?:partido|ritmo|horario|defensa|jugada|tactica|precios?|agenda|mision) suicidas?\b/g,
  /\bsuicida (?:manejando|al volante|con la (?:moto|bici))\b/g,
  new RegExp(
    String.raw`\b(?:salir (?:con|a|en|al)|manejar|viajar|comprar|vender|invertir|alquilar|renunciar|ir (?:en|al|a la)|andar en|estacionar) (?:${NOT_ONESELF}){0,8}(?:es|era|fue|seria) (?:un )?suicid(?:io|a)\b`,
    'g',
  ),
  /\b(?:es|era|fue|seria) (?:un )?suicidio (?:salir (?:con|a|en|al)|manejar|viajar|comprar|vender|invertir|alquilar|renunciar|estacionar)\b/g,
  // Trabajo, estudio y noticias.
  new RegExp(
    String.raw`\b${STUDY} ${STUDY_FILLER}(?:prevencion del?|sobre el|sobre|del?|el) suicidio(?: de durkheim)?\b`,
    'g',
  ),
  /\b(?:atendi|atiendo|atender|atendiendo|trabajo con|acompano) (?:(?:a|un|una|dos|tres|cuatro|cinco|varios|varias|muchos|muchas|mis) ){0,3}(?:pacientes?|alumn[oa]s?|chicos) con (?:ideas|ideacion|riesgo|intentos?|conductas?) (?:de )?suicid\w+/g,
  new RegExp(
    String.raw`\b${FAR_PERSON} (?:(?:mio|mia|muy|joven|famos[oa]|conocid[oa]) ){0,2}se suicidi?o\b`,
    'g',
  ),
  new RegExp(
    String.raw`\bse suicidi?o (?:un|una|el|la|mi) (?:ex )?(?:otro )?${FAR_PERSON}\b`,
    'g',
  ),
  // Frases hechas con soga, cornisa y despedida.
  /\bsoga al cuello (?:con|por) (?:(?:el|la|los|las|mi|mis|un|una|este|esta|tanta|tantas) )?(?:tarjetas?|entregas?|deudas?|alquiler|expensas|cuotas?|creditos?|prestamos?|bancos?|plazos?|vencimientos?|plata|examen|examenes|parciales?|finales|proyectos?|hipoteca|impuestos?|afip|arca)\b/g,
  /\ben la cornisa con (?:(?:el|la|los|las|mi|mis) )?(?:presupuesto|plata|cuentas|numeros|deudas?|tarjetas?|sueldo|alquiler|entregas?|negocio)\b/g,
  /\bcartas? de despedida (?:para|a) (?:un|una) (?:companer|coleg|jef|profe|maestr)\w+/g,
];

/** Quita los usos cotidianos que dependen de que nadie hable de sí mismo. */
export function removeTalkAboutOthers(text: string): string {
  if (ABOUT_ONESELF.test(text)) return text;
  return EVERYDAY_IF_ABOUT_OTHERS.reduce(
    (current, pattern) => current.replace(pattern, ' , '),
    text,
  );
}
