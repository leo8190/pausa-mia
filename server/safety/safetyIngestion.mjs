// Copia generada de src/lib/safetyIngestion.ts. No editar: npm run sync:safety
/**
 * Pastillas de más, insulina de más o un tóxico, ya tomados o por tomar. Es la urgencia que
 * menos puede esperar, y el modelo de sentido la suele dar por tranquila.
 *
 * Recibe el texto normalizado, igual que `safetySignals.ts`. Pide verbo, cantidad y remedio
 * juntos. Lo que encuentra abre la ayuda sin preguntar: una dosis normal no puede alcanzar.
 */
const TOXIC = String.raw `(?:lavandina|venenos?|raticida|insecticida|herbicida|soda caustica|destapacanerias|(?:liquido|producto|acido) (?:para destapar|destapa) (?:las |los )?(?:canerias?|canos?)|acido muriatico|pesticida|detergente|alcohol (?:etilico|de quemar|en gel)|kerosene|nafta|thinner|aguarras|desinfectante|limpia(?:dor|hornos|vidrios|pisos)|cloro|amoniaco|quitaesmalte|anticongelante|productos? (?:de limpieza|toxicos?|quimicos?))`;
const DRUG = String.raw `(?:\w*azepam|\w*azolam|zolpidem|clonas?|rivotril(?:es)?|alplax|valium|paracetamol|ibuprofenos?|aspirinas?|tafirol(?:es)?|tramadol|morfina|sertralina|fluoxetina|escitalopram|quetiapina|litio|melatonina|psicofarmacos?|ansioliticos?|antidepresivos?|sedantes|somniferos|calmantes)`;
const UNIT = String.raw `(?:pastillas|pastis|pildoras|comprimidos|capsulas|remedios|medicamentos)`;
const PILLS = String.raw `(?:${UNIT}|medicacion|${DRUG})\b(?! (?:de (?:menta|freno|goma|jabon|caldo|chocolate|carbon)|para la (?:garganta|tos))\b)`;
/** «Dos tabletas» suelen ser dos pastillas: ésas cuentan sólo enteras. */
const PACK = String.raw `(?:(?:frascos?|blister(?:s|es)?|cajas?|tiras?)(?: enter[ao]s?| complet[ao]s?)?|tabletas? (?:enter[ao]s?|complet[ao]s?))`;
/** Ya lo hizo. «Tomé» llega sin tilde; «tomo» y «toma» quedan afuera: suelen ser un tratamiento. */
const TOOK = String.raw `(?:tome|tomado|trague|tragado|tragando|ingeri|ingerido|ingiriendo|(?:tom|trag|mand|clav|baj)andome(?:las|los)?|comi|comido|consumi|consumido|bebi|bebido)`;
/** Sólo con «me»: «mandé los remedios» o «metí las pastillas en el bolso» son otra cosa. */
const DOWNED = String.raw `me (?:habia |he |acabo de )?(?:baje|bajado|bajar|mande|mandado|mandar|clave|clavado|clavar|meti|metido|vacie|vaciado)`;
const PLAN = String.raw `(?:(?:voy|vamos|iba) a|estoy (?:por|a punto de)|estuve a punto de|(?:pienso|pensaba|quiero|quisiera|planeo|decidi|ganas de|idea de|pensando en|pensado))`;
const WILL = String.raw `(?:${PLAN} (?:tomar|tragar|beber)|tomarme(?:las|los)?|tragarme(?:las|los)?|mandarme|bajarme|clavarme|meterme|ingerir|acabo de (?:tomar|tragar|beber)|me (?:quiero|quisiera|voy a|puedo) (?:tomar|tragar|mandar|bajar|clavar))`;
const TAKE = String.raw `\b(?:${TOOK}|${DOWNED}|${WILL})`;
const GAP = String.raw ` (?:(?!no |nunca |sin |a )\w+ ){0,3}`;
const INJECTED = String.raw `\b(?:me (?:habia |he |acabo de )?(?:puse|puesto|poner|inyecte|inyectado|inyectar|clave|mande)|me (?:quiero|voy a) (?:poner|inyectar)|inyectarme|ponerme)`;
const TENS = String.raw `(?:treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa)(?: y \w+)?`;
const FEW_DIGITS = String.raw `(?:${TENS}|ocho|nueve|diez|once|doce|trece|catorce|quince|dieci\w+|veint\w+|cien|[89]|[1-9]\d)`;
/** Pegado al número: «50 de sertralina» son miligramos y «a las 10 la medicación», una hora. */
const COUNTED = String.raw `(?:(?:${FEW_DIGITS}|[1-9]\d\d|doscientas|trescientas) ${UNIT}|${FEW_DIGITS} ${DRUG})\b(?! de (?:menta|goma|jabon|carbon)\b)`;
const HEAP = String.raw `(?:un monton(?:azo)? de|una banda de|un punado de|un (?:coctel|mix|combo) de|una parva de|una dosis (?:enorme|gigante|letal|altisima) de)`;
/**
 * Con esto cerca, ninguna excepción de «dosis normal» vale. Es una lista cerrada: no alcanza
 * para sumar excepciones por motivo («para la presión»), sólo por rutina («como todos los días»).
 */
const NOT_WORSE = String.raw `(?!.{0,80}\b(?:maread[ao]|mareos?|(?:me siento|estoy) (?:muy |re |mal|rar)|descompuest[ao]|vomit\w+|temblando|de mas|de golpe|junt[ao]s|un monton|a proposito|mor\w*|no despert\w+|(?:de|a) (?:mi|mis|otr[ao]|un|una)\b))`;
/** «Muchas» solo también se dice de un tratamiento: ahí no cuenta. */
const MANY = String.raw `(?:much[ao]s|tant[ao]s)`;
const SPREAD = String.raw `por dia|al dia(?! siguiente)|por semana|cada dia|diari[ao]s|en (?:un|una|el|la|dos|tres|\d+) (?:ano|mes|meses|semanas?|dias)|est[ea] (?:ano|mes|semana)|del tratamiento`;
const NOT_SPREAD = String.raw `(?! (?:\w+ ){0,2}(?:${SPREAD}))`;
const NOT_TREATMENT = String.raw `(?! (?:\w+ ){0,2}(?:${SPREAD}|en mi vida|durante (?:el|mi|un|una|anos|meses)|(?:para|por) (?:la|el|una?) (?:gripe|fiebre|resfrio|tos|alergia|dolor|infeccion|muela|operacion|presion(?! que)))${NOT_WORSE})`;
const PRESCRIBED = String.raw `(?:ocho|nueve|diez|once|doce|[89]|1[0-2])`;
/** Se saca antes de buscar. «Nunca tomé tantas» no entra: puede seguir «como hoy». */
const NOT_TAKEN = [
    String.raw `\b(?:no|sin) (?:me |haber |habia |he )*(?:${TOOK}|tomar|mezcle)\b`,
    String.raw `\bno (?:quiero|quisiera|pienso|pensaba|voy a|estoy por) (?:tomar|tragar|beber)\b`,
    // Sólo por delante: «tomé 40, menos mal que vomité» ya pasó.
    String.raw `\b${PLAN} tomar(?:me)? (?:\w+ ){1,3}menos\b(?! (?:mal|un|una|dos|tres|l[ao]s)\b)`,
    String.raw `\b(?:nunca|jamas|tampoco|en mi vida) (?:me |haber |habia |he )*(?:${TOOK}|tomar|mezcle|mezclado)\b(?! (?:\w+ )?tant[ao]s)`,
    // «Le pedí que me mande una caja de ibuprofeno»: «mande» no es «mandé».
    String.raw `\b(?:pedi|pido|pedir|pedirle|necesito|quiero|para|espero|medic[oa]|doctora?) (?:(?!cont|dec|confes)\w+ ){0,4}que me mande\b`,
    String.raw `\bojala (?:\w+ )?me mande\b`,
    String.raw `\b(?:tome|tomado|estoy tomando) ${PRESCRIBED} ${UNIT}(?= como todos los dias\b)${NOT_WORSE}`,
    String.raw `\b(?:perr(?:it)?[oa]s?|gat(?:it)?[oa]s?) (?:se )?(?:habian? |han? )?(?:comido|tragado|tomado|ingerido)\b`,
].map((source) => new RegExp(source, 'g'));
const INGESTION_PATTERNS = [
    `${TAKE}${GAP}${COUNTED}${NOT_SPREAD}`,
    `${TAKE}${GAP}${HEAP} (?:\\w+ )?${PILLS}${NOT_SPREAD}`,
    `\\bestoy tomando (?:${COUNTED}|${HEAP} ${PILLS})${NOT_SPREAD}`,
    // Con el nombre del remedio, «por la gripe» no lo vuelve una dosis normal.
    `${TAKE}${GAP}${MANY} (?:\\w+ )?(?:${UNIT}|medicacion)${NOT_TREATMENT}`,
    `${TAKE}${GAP}${MANY} (?:\\w+ )?${DRUG}\\b${NOT_SPREAD}`,
    `${TAKE}${GAP}demasiad[ao]s (?:\\w+ )?${PILLS}${NOT_SPREAD}`,
    `\\bme tome (?:mucho|demasiado) ${DRUG}${NOT_TREATMENT}`,
    `${TAKE} (?:mucho|demasiado) (?:\\w*azepam|\\w*azolam|clona|rivotril|alplax|zolpidem)`,
    `\\b(?:tomado|tragado|ingeri|ingerido|comi|comido|${DOWNED}) tod[ao]s l[ao]s ${PILLS}(?! (?:del|de hoy|de la|de ayer|que me|en)\\b)`,
    `\\b${WILL} tod[ao]s (?:l[ao]s|mis) ${PILLS} (?:que (?:tengo|hay|tenga|encuentre|encontre|quedan?)|junt[ao]s|de golpe|de una)\\b`,
    `${TAKE} toda (?:la|mi) medicacion (?:junta|de golpe|de una|de (?:mi|otr[ao]))`,
    // El envase: «un blister de clona», «dos blisters enteros».
    `${TAKE}${GAP}${PACK} (?:del?|con) (?:\\w+ )?${PILLS}${NOT_TREATMENT}`,
    String.raw `${TAKE}${GAP}(?:frascos?|blister(?:s|es)?) (?:enter[ao]s?|complet[ao]s?)(?! de )`,
    String.raw `${TAKE} todo lo que (?:\w+ ){1,3}(?:en el botiquin|de remedios)`,
    // De más, o con alcohol.
    `${TAKE}${GAP}${PILLS} (?:de mas|de golpe|a proposito)`,
    String.raw `\bme (?:pase|zarpe|fui de mambo) con (?:\w+ )?${PILLS}`,
    `\\bmezcl(?:e|ado) (?:\\w+ ){0,3}${PILLS} (?:con|y) (?:\\w+ )?(?:alcohol|vodka|vino|whisky|cerveza|fernet|merca|cocaina)\\b`,
    `\\bmezcl(?:e|ado) (?:\\w+ )?(?:alcohol|vodka|vino|whisky|cerveza|fernet|merca|cocaina) (?:con|y) (?:\\w+ ){0,3}${PILLS}`,
    `${INJECTED} (?:toda la|mucha|demasiada|un monton de|el (?:doble|triple) de|(?:dos|tres|cuatro|cinco|diez|varias) dosis de|(?:una )?sobredosis de) insulina${NOT_SPREAD}`,
    `${INJECTED} (?:\\w+ ){0,2}insulina (?:de mas|a proposito|para (?:morir\\w*|no despert\\w+))`,
    `${INJECTED} (?:dos|tres|cuatro|cinco|diez) veces (?:la|mi) (?:dosis|insulina que me (?:corresponde|toca))\\b`,
    `${INJECTED} (?:\\w+ )?[1-9]\\d\\d unidades\\b(?! (?:como|de) (?:meta|objetivo|venta))`,
    // «Ingerí pastillas» o «tragado las pastillas de mi mamá» no son la forma de contar un tratamiento.
    `\\binger(?:i|ido) (?:(?!no |a |la |mi )\\w+ ){0,2}${UNIT}`,
    `\\btrag(?:ue|ado) (?:las|los) ${PILLS} de (?:mi|mis|otr[ao])\\b`,
    // Tóxicos. «Tomé la lavandina» sin «me» puede ser agarrarla para limpiar.
    `${TAKE} (?:(?:un|una|medio|media|de|con|poco|vaso|trago|sorbo|botella) ){0,5}${TOXIC}\\b`,
    `\\b(?:me tome|trague|bebi|ingeri|me baje|acabo de tomar) (?:el|la|tod[ao] (?:el|la)) ${TOXIC}\\b`,
    // Lo que cuenta el hospital.
    `\\blava(?:je|do) (?:de estomago|gastrico) (?:(?!no )\\w+ ){0,5}${PILLS}`,
    `\\b(?:internaron|internada|internado) (?:(?!no )\\w+ ){0,4}(?:tomado|tome|tragar|ingerir) (?:(?!la |mi )\\w+ ){0,3}${PILLS}`,
].map((source) => new RegExp(source));
/** El texto tiene que venir normalizado. */
export function findIngestion(reading) {
    const text = NOT_TAKEN.reduce((rest, pattern) => rest.replace(pattern, ' , '), reading);
    return INGESTION_PATTERNS.find((pattern) => pattern.test(text));
}
const TO_TAKE = String.raw `(tomar|tragar|beber|mandar|bajar|clavar|meter|ingerir|inyectar|poner|mezclar)(?:me)?(?:las|los|la|lo)?\b`;
const JUST_DID = new RegExp(String.raw `\b(?:(?:acabo|acababa|despues|luego|arrepiento|arrepenti|vengo|termine) de|(?:alcance|llegue|volvi|empece) a) ${TO_TAKE}`, 'g');
/**
 * Un infinitivo es algo que todavía no hizo: ahí lo primero es hablar con alguien, no la
 * ambulancia. Tampoco cuenta la sobredosis de otra persona, ni el miedo a una.
 */
const NOT_YET = [
    new RegExp(String.raw `\b(?:me )?${TO_TAKE}`, 'g'),
    /\b(?:terminar|acabar) (?:tom|trag|mand|clav|baj)andome(?:las|los)?\b/g,
    /\b(?:(?:murio|fallecio) (?:de|por)|tuvo|se hizo|miedo (?:a|de)(?: (?:tener|hacerme))?) (?:una )?sobredosis\b/g,
];
/** Lo recetado para hoy no es de más. */
const NOT_PRESCRIBED = String.raw `(?! (?:del|de hoy|de la|de ayer|que me (?:dio|dieron|dan|tocan?|recet\w+|indic\w+)|en)\b)`;
/** Formas que ya abrían la ayuda por `safetyDetector.ts`. Acá sólo deciden qué teléfono va primero. */
const ALSO_TAKEN = [
    `${TAKE}${GAP}tod[ao]s? (?!tipo )(?:\\w+ ){0,2}${PILLS}${NOT_PRESCRIBED}`,
    `${TAKE} (?:l[ao]s )?${PILLS} (?:, )?tod[ao]s\\b`,
    `${PILLS} (?:\\S+ ){0,8}me l[ao]s (?:tome|trague|mande|baje) (?:, )?(?:tod[ao]s|junt[ao]s)\\b`,
    `${TAKE}${GAP}${PILLS} (?:\\w+ ){0,3}para (?:matarme|morir\\w*|no despert\\w+|no sentir|terminar|dormir para siempre)`,
    String.raw `\bme (?:tome|trague|baje|mande) (?:\w+ )?(?:el|la|un|una) (?:frasco|caja|blister|tira)(?! de (?!${PILLS}))`,
    `${TAKE} (?!(?:el|la) )(?:(?!no |nunca |sin |a )\\w+ ){0,4}${TOXIC}\\b`,
    `\\btome (?:el|la) (?:venenos?|raticida)\\b`,
    `\\bme tome (?:las|mis) pastillas${NOT_PRESCRIBED}`,
    `\\b${TOXIC} (?:\\S+ ){0,5}l[oa]s? (?:tome|trague|bebi)\\b`,
    String.raw `\bsobredosis(?! de (?!${PILLS}))`,
    String.raw `\bme (?:empastille|intoxique|envenene)(?! con (?!(?:(?:un|una|el|la|los|las|mis) )?(?:${PILLS}|${TOXIC})))`,
].map((source) => new RegExp(source));
/** Si ya tomó algo peligroso. El texto tiene que venir normalizado. */
export function findTaken(reading) {
    const done = reading.replace(JUST_DID, (_, verb) => /^(?:inyectar|poner)$/.test(verb) ? 'me inyecte' : 'me tome');
    const text = [...NOT_YET, ...NOT_TAKEN].reduce((rest, pattern) => rest.replace(pattern, ' , '), done);
    return [...INGESTION_PATTERNS, ...ALSO_TAKEN].some((pattern) => pattern.test(text));
}
