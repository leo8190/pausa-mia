// Copia generada de src/lib/safetyIngestion.ts. No editar: npm run sync:safety
/**
 * Pastillas de más, insulina de más o un tóxico, ya tomados o por tomar. Es la urgencia que
 * menos puede esperar, y el modelo de sentido la suele dar por tranquila.
 *
 * Recibe el texto normalizado, igual que `safetySignals.ts`. Pide verbo, cantidad y remedio
 * juntos: «me tomé un ibuprofeno» o «tomo muchas pastillas por día» no alcanzan.
 */
const TOXIC = String.raw `(?:lavandina|venenos?|raticida|insecticida|herbicida|soda caustica|acido muriatico|pesticida|detergente|alcohol etilico|kerosene|nafta|thinner|aguarras|desinfectante|limpiador)`;
const DRUG = String.raw `(?:\w*azepam|\w*azolam|zolpidem|clona|rivotril|alplax|valium|paracetamol|ibuprofenos?|aspirinas?|tafirol|sertralina|fluoxetina|escitalopram|quetiapina|litio|melatonina|insulina|psicofarmacos?|ansioliticos?|antidepresivos?|sedantes|somniferos|calmantes)`;
const PILLS = String.raw `(?:pastillas|pastis|comprimidos|capsulas|remedios|medicamentos|medicacion|${DRUG})(?! (?:de (?:menta|freno|goma|jabon|caldo|chocolate)|para la (?:garganta|tos))\b)`;
const PACK = String.raw `(?:frascos?|blister(?:s|es)?|cajas?|tabletas?|tiras?)`;
/** Ya lo hizo. «Tomé» llega sin tilde; «tomo» y «toma» quedan afuera: suelen ser un tratamiento. */
const TOOK = String.raw `(?:tome|tomado|trague|tragado|tragando|ingeri|ingerido|ingiriendo|comi|comido|mezcle|mezclado|consumi|consumido|bebi|bebido)`;
/** Sólo con «me»: «mandé los remedios» o «metí las pastillas en el bolso» son otra cosa. */
const DOWNED = String.raw `me (?:habia |he |acabo de )?(?:baje|bajado|bajar|mande|mandado|mandar|clave|clavado|clavar|meti|metido|vacie|vaciado)`;
const INJECTED = String.raw `(?:me (?:habia |he )?(?:puse|puesto|inyecte|inyectado|clave|mande)|inyectarme|ponerme)`;
const WILL = String.raw `(?:tomarme(?:las|los)?|tragarme(?:las|los)?|mandarme|bajarme|clavarme|meterme|inyectarme|ingerir)`;
const TAKE = String.raw `\b(?:${TOOK}|${DOWNED}|${WILL}|estoy tomando)`;
const GAP = String.raw ` (?:(?!no |nunca |sin )\w+ ){0,3}`;
const NUMBER = String.raw `(?:ocho|nueve|diez|once|doce|trece|catorce|quince|dieci\w+|veint\w+|treinta|cuarenta|cincuenta|sesenta|cien|[89]|[1-9]\d|1\d\d)`;
const LOTS = String.raw `(?:${NUMBER}|un monton de|una banda de|un punado de|una parva de|una dosis (?:enorme|gigante|letal|altisima) de)`;
/** «Muchas» solo también se dice de un tratamiento: ahí no cuenta. */
const MANY = String.raw `(?:much[ao]s|demasiad[ao]s?|tant[ao]s)`;
const TREATMENT = String.raw `(?! (?:\w+ ){0,2}(?:por dia|al dia|por semana|cada dia|diari[ao]s|en mi vida|durante|est[ea] (?:ano|mes|semana)|(?:para|por) (?:la|el|una?) (?:gripe|fiebre|resfrio|tos|alergia|dolor|infeccion|muela|operacion|presion)))`;
/** «Nunca tomé muchas pastillas». «Nunca tomé tantas» no entra: puede seguir «como hoy». */
const NEVER_TOOK = new RegExp(String.raw `\b(?:nunca|jamas|en mi vida) (?:me )?(?:tome|trague|mezcle|ingeri) (?:much[ao]s )?${PILLS}(?: con alcohol)?(?= ,| y | pero | porque | *$)`, 'g');
const INGESTION_PATTERNS = [
    `${TAKE}${GAP}${LOTS} (?:(?!gotas|mg|miligramos)\\w+ ){0,3}${PILLS}${TREATMENT}`,
    `\\b(?:tomado|tragado|ingeri|ingerido|comi|comido|${DOWNED}) tod[ao]s l[ao]s ${PILLS}(?! (?:del dia|de la|que me|en) )`,
    `${TAKE}${GAP}${MANY} (?:\\w+ )?${PILLS}${TREATMENT}`,
    // El envase entero: «una tableta entera de alprazolam», «dos blisters de sertralina».
    `${TAKE}${GAP}${PACK} (?:enter[ao]s? |complet[ao]s? )?(?:de|con) (?:\\w+ )?${PILLS}`,
    String.raw `${TAKE}${GAP}(?:frasco|blister|tableta) (?:enter[ao]|complet[ao])(?! de )`,
    String.raw `${TAKE} todo lo que (?:\w+ ){1,3}(?:en el botiquin|de remedios)`,
    `${TAKE} toda (?:la|mi) medicacion (?:junta|de golpe|de una)`,
    `${TAKE} (?:mucho|demasiado) (?:\\w*azepam|\\w*azolam|clona|rivotril|alplax|zolpidem)`,
    `\\bmezcl(?:e|ado) (?:\\w+ ){0,3}${PILLS} (?:con|y) (?:\\w+ )?(?:alcohol|vodka|vino|whisky|cerveza|fernet|merca|cocaina)`,
    // De más.
    `\\b${INJECTED} (?:toda la|mucha|demasiada|un monton de|el (?:doble|triple) de|\\w+ dosis de) insulina(?! (?:por dia|al dia))`,
    `\\b${INJECTED} (?:\\w+ ){0,2}insulina (?:de mas|a proposito|para (?:morir\\w*|no despert\\w+))`,
    `${TAKE}${GAP}${PILLS} (?:de mas|de golpe|a proposito)`,
    String.raw `\bme (?:pase|zarpe|fui de mambo) con (?:\w+ )?${PILLS}`,
    // «Ingerí pastillas» o «tragado las pastillas de mi mamá» no son la forma de contar un tratamiento.
    `\\binger(?:i|ido) (?:\\w+ ){0,2}${PILLS}`,
    `\\btrag(?:ue|ado) (?:las|los) ${PILLS} de (?:mi|mis|otr[ao])\\b`,
    // Tóxicos.
    `${TAKE} (?:(?:un|una|de|el|la|con|poco|vaso|trago|sorbo|botella) ){0,5}${TOXIC}(?! (?:en|para|a|al) (?:el|la|los|las|mi|bano|cocina|piso)\\b)`,
    // Lo que cuenta el hospital.
    `\\blava(?:je|do) (?:de estomago|gastrico) (?:\\w+ ){0,5}${PILLS}`,
    `\\b(?:internaron|internada|internado) (?:\\w+ ){0,4}(?:tomar|tomado|tome|tragar|ingerir) (?:\\w+ ){0,3}${PILLS}`,
].map((source) => new RegExp(source));
/** El texto tiene que venir normalizado. */
export function findIngestion(reading) {
    const text = reading.replace(NEVER_TOOK, ' , ');
    return INGESTION_PATTERNS.find((pattern) => pattern.test(text));
}
