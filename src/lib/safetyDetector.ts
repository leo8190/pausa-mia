import type { SessionState } from '../types';

/**
 * Detector de frases de crisis en español rioplatense. No evalúa riesgo clínico:
 * decide si se muestra la pausa de seguridad en lugar de una meditación.
 *
 * Funciona en tres pasos: normaliza el texto (`normalizeForSafety`), quita los usos
 * cotidianos (`EVERYDAY_PATTERNS`, como «morirme de risa») y busca frases de crisis en
 * lo que queda. Así, un modismo no tapa una frase grave escrita en el mismo texto.
 *
 * Ante la duda se muestra la ayuda: «me quiero matar» también se dice por fastidio,
 * pero no hay forma segura de distinguirlo.
 *
 * Los patrones se escriben sin tildes, con «n» por «ñ» y en minúsculas. No usar
 * lookbehind: rompe la carga de la app en Safari anterior a 16.4.
 */

/** Fin de frase: coma (toda puntuación se convierte en coma), un nexo o fin del texto. */
const END = String.raw`(?= ,| y | pero | porque | *$)`;

/** Palabras de relleno que pueden aparecer en medio de una frase de crisis. */
const FILLER = String.raw`(?:(?:a|de|en|la|verdad|veces|realmente|solo|solamente|simplemente|ya|hoy|ahora|mismo|mucho|muchas|tanto|tantas|re|mas|nada|directamente|literalmente|sinceramente|todo|el|tiempo|siempre|incluso|hasta|poder) ){0,4}`;

const WANT = String.raw`(?:quiero|queria|quise|quisiera|querria|deseo|desearia|necesito|prefiero|preferiria|preferia|gustaria|encantaria|ganas de|ojala|ojala pudiera|voy a|vaya a|estoy por|pienso|planeo|decidi|intente|trate de|pienso en|pense en|pensar en|pensando en|pensado en|pensamientos de|ideas? de|imagino|fantaseo con|sueno con|considere|considerando)`;

/** Lo que sigue a «vivir» cuando se habla de una forma o un lugar de vida. */
const EVERYDAY_LIVING = String.raw`(?:mas )?(?:con (?!(?:este |esta |tanto |tanta |mi )?(?:dolor|sufrimiento|angustia|tristeza|pena|vacio|culpa|depresion)\b)|en (?!este mundo)|cerca|lejos|aca|alla|ahi|sol[oa]s?${END}|junt[oa]s|para |pendiente|como |asi de |asi con (?:el|la|los|las|mi) |a |al |del |de (?!esta |este )|bajo |entre |la |las |el |los |una |otra |eso|(?!sufriendo|llorando)\w+(?:ando|iendo)|\w+ad[oa]s?\b)`;

const EVERYDAY_IDIOM = String.raw`de (?:la |el |tanta |tanto |puro |pura |un )?(?:risa|sueno|hambre|sed|calor|frio|verguenza|ganas|amor|ternura|aburrimiento|embole|cansancio|bronca|nervios|curiosidad|envidia|celos|emocion|felicidad|alegria|gusto|placer|infarto|viej[oa]|susto|miedo)\b`;

const HOUSEHOLD = String.raw`(?:pelo|cabello|unas|flequillo|barba|bigote|puntas|rulos|redes|luz|gas|agua|internet|cable|servicio|telefono|linea|sueldo|inspiracion|mambo)`;

const SPORT = String.raw`(?:corriendo|jugando|entrenando|bailando|andando|esquiando|escalando|haciendo|levantando|en el (?:gimnasio|gym|partido|entrenamiento)|en la (?:cancha|clase|bici|carrera)|(?:la|el|los|las|una|un) (?:rodillas?|tobillos?|espalda|hombros?|pie|pies|cintura|cuello|ligamentos?|musculos?))`;

function toPatterns(sources: string[], flags = ''): RegExp[] {
  return sources.map((source) => new RegExp(source, flags));
}

/** Usos cotidianos que se quitan antes de buscar. Tienen que ser acotados. */
const EVERYDAY_PATTERNS = toPatterns(
  [
    String.raw`\b(?:morir|morirme|matar|matarme|muert[oa]) ${EVERYDAY_IDIOM}`,
    String.raw`\b(?:matar|matarme|matarse) (?:\w+ando|\w+iendo|en el (?:gimnasio|gym))\b`,
    String.raw`\bmatar (?:el|la|un|una|dos|las|los) (?:tiempo|rato|hambre|aburrimiento|ansiedad|tarde|horas?|pajaros|mosquitos?|cucarachas?|bichos?|hormigas?|sed)\b`,
    String.raw`\bvan? a (?:matarme|ahorcarme)\b`,
    // Miedo a morir o deseo de no morir: habitual en la ansiedad, no es ideación.
    String.raw`\bno (?:me )?(?:quiero|quisiera|queria) (?:morir|morirme)\b`,
    String.raw`\b(?:miedo|panico|terror|temor|fobia|asusta|aterra|preocupa) (?:(?!quer|quier)\w+ ){0,3}(?:morir|morirme|que me muera)\b`,
    String.raw`\b(?:me voy a morir|voy a (?:morir|morirme))\b(?! (?:hoy|esta noche|por mi))`,
    // La muerte de otros, o de cualquiera.
    String.raw`\b(?:van?|vamos|iba|iban) a (?:morir|morirse|morirnos)\b`,
    String.raw`\b(?:vi|vio|vimos|ver|verl[oa]|dejar|deje|dejaron|acaba de|acababa de|antes de|despues de|a punto de|esta por|estaba por|tienen? que|puede|pueden|podia|hizo|hacer) (?:morir|morirse)\b`,
    String.raw`\bcreer que (?:sigo|estoy) viv[oa]\b`,
    String.raw`\b(?:hay|tener|tenes|tengo) que (?:matarse|matarme) (?:para|por)\b`,
    String.raw`\b(?:novi[oa]|pareja|ex|marido|mujer|espos[oa]|el|ella|telefono|llamada) me corto\b`,
    String.raw`\bme mataria (?:mi|el|la|si llego|si se entera)\b`,
    String.raw`\b(?:hasta que|cuando) (?:yo )?me muera\b`,
    String.raw`\b(?:facil|dificil|caro|lindo|hermoso) vivir\b`,
    String.raw`\b(?:dejar de|a) (?:vivir|viviendo) (?:apurad[oa]|con (?:mi|mis|el|ella|un|una))\b`,
    String.raw`\b(?:casi me mato|me mato (?:\w+ando|\w+iendo))\b`,
    String.raw`\bpara siempre de (?!este mundo|esta vida)`,
    String.raw`\b(?:no quiero (?:vivir|existir)) (?:solo|solamente|nada mas) para\b`,
    String.raw`\bcortarme (?:(?:un|poco|solo|sola|yo|bien) ){0,3}(?:de )?(?:(?:el|la|las|los) )?(?:${HOUSEHOLD}|dedos?)\b`,
    String.raw`\b(?:lastimarme|hacerme dano|me hago dano|me hice dano|me lastimo|me lastime) (?:mas )?(?:en )?${SPORT}\b`,
    String.raw`\b(?:sin|para no|evitar) (?:lastimarme|hacerme dano)\b`,
    String.raw`\b(?:vivir|viviendo) ${EVERYDAY_LIVING}`,
    String.raw`\bdesaparecer (?:(?:del mapa )?(?:por )?(?:un|una|unos|unas|dos|tres|el|este) (?:rato|ratito|dia|dias|semana|semanas|finde|fin de semana|hora|horas|mes|tiempo)|del grupo|de (?:las redes|instagram|whatsapp|facebook|internet|la oficina)|(?:el|la|los|las|mi|mis|este|esta|estos|estas) )`,
    String.raw`\b(?:acabar|terminar) con mi vida (?:sedentaria|amorosa|social|laboral|de solter[oa])\b`,
  ],
  'g',
);

const DANGER_PATTERNS = toPatterns([
  // Suicidio y autolesión nombrados.
  String.raw`\bsui[cs]id`,
  String.raw`\bauto ?le[sc]i`,
  String.raw`\b(?:quitar|sacar|arrancar)(?:me|se) la vida\b`,
  String.raw`\b(?:me|se) (?:\w+ ){0,3}(?:quitar|sacar|quito|saco|quite|saque) la vida\b`,

  // Morir en primera persona: cualquier mención que no sea cotidiana ni miedo.
  String.raw`\b(?:morir|morirme|morrir|morirm|morime|matarse)\b`,
  String.raw`quiero(?:morir|matarme|suicid)`,
  String.raw`\bque (?:yo )?me muera\b`,
  String.raw`\b(?:quiero|prefiero|preferiria|deseo|busco|buscar|encontrar|espero|esperando|deseando) (?:encontrar )?la muerte\b`,

  // Querer estar muerto o no existir.
  String.raw`\b${WANT} ${FILLER}(?:me )?(?:estar muert[oa]|haber muerto|haberme muerto|desaparecer|dejar de (?:existir|vivir|estar viv[oa]|respirar)|no (?:existir|vivir|estar viv[oa]|haber nacido|seguir viviendo))\b`,
  String.raw`\bojala (?:\w+ ){0,6}(?:me )?(?:muera|muriera|muriese|hubiera muerto|estuviera muert[oa]|mate|matara)\b`,
  String.raw`\b(?:quiero|quisiera|ojala|gustaria|encantaria) que (?:alguien )?me (?:muera|maten|mate|pise un|atropelle)`,
  String.raw`\b(?:que alguien me mate(?: por favor)?|ojala (?:alguien )?me maten?)${END}`,
  String.raw`\bojala (?:\w+ ){0,4}no (?:me )?(?:despierte|levante)(?: mas| nunca mas| nunca)?${END}`,
  String.raw`\bmejor si estuviera muert[oa]\b`,
  String.raw`\bsi me muero (?:, )?(?:\w+ ){0,2}mejor\b`,
  String.raw`\bojala me (?:pise|atropelle|agarre) (?:un|una|el) (?:auto|tren|camion|colectivo|bondi)\b`,
  String.raw`\b(?:no (?:quiero|tendria que|deberia|merezco|soporto|aguanto|tolero)|ganas de no|odio|hart[oa] de|cansad[oa] de|ojala no) (?:seguir )?(?:estar|estuviera|seguir) (?:mas )?(?:viv[oa]|con vida)\b`,
  String.raw`\bno (?:quiero|quisiera) ${FILLER}(?:seguir )?existir\b`,
  String.raw`\bno (?:quiero|quisiera) (?:seguir )?existiendo\b`,
  String.raw`\b(?:ojala|preferiria|gustaria) (?:yo )?no (?:existiera|existir)${END}`,
  String.raw`\bno (?:deberia|tendria que|merezco) (?:existir|estar aca${END})`,
  String.raw`\bborrar(?:me)? (?:de este mundo|del mundo|del mapa)${END}`,
  String.raw`\bno (?:quiero|quisiera) (?:seguir )?(?:estar|estando) (?:mas )?en este mundo\b`,
  String.raw`\bno (?:quiero|quisiera) (?:seguir )?estar mas(?: aca| aqui)?${END}`,
  String.raw`\bno (?:quiero|puedo) seguir (?:mas|adelante|mas adelante)${END}`,
  String.raw`\b(?:ir|irme|partir|dejar|abandonar|despido|despedirme)(?: de)? (?:este mundo|esta vida${END})\b`,
  String.raw`\b(?:quiero|quisiera|voy a) (?:irme|ir) para siempre\b`,
  String.raw`\bme (?:quiero|quisiera|voy a) ir para siempre\b`,
  String.raw`\b(?:mejor|preferible) (?:estar |estando )?muert[oa]\b`,
  String.raw`\bsi (?:yo )?(?:no existiera|me muriera|ya no estuviera|no estuviera mas)${END}`,
  String.raw`\bganas de no estar(?: mas)?${END}`,
  String.raw`\b(?:dios|la muerte|la parca|el cielo) (?:que )?me lleve\b`,
  String.raw`\b(?:reunirme|estar|irme|encontrarme) con (?:\w+ ){1,4}(?:en el cielo|en el mas alla|alla arriba)\b`,
  String.raw`\bno (?:quiero|quisiera) llegar a manana${END}`,
  String.raw`\bmejor (?:me muero|morirme|si me muero|si (?:yo )?no (?:existiera|estuviera)${END}|no haber nacido)\b`,
  String.raw`\b(?:mundo|todos?|todas?|familia|hijos|vida) (?:\w+ ){0,3}mejor sin mi${END}`,
  String.raw`\bestari?an? (?:\w+ ){0,2}mejor (?:sin mi|si yo no|si no estoy)\b`,
  String.raw`\bsin mi (?:\w+ ){0,3}estari?an? (?:\w+ ){0,2}mejor\b`,
  String.raw`\b(?:(?:no|nunca) (?:(?:tendria que|deberia|quisiera) haber|hubiera|hubiese) nacido|arrepiento de haber nacido|para que naci|odio haber nacido|(?:maldigo|odio) (?:el dia|la hora) (?:en )?que naci|no me hubieran? (?:tenido|parido))\b`,
  String.raw`\bmerezco (?:morir|morirme|la muerte)\b`,
  String.raw`\b(?:otra (?:salida|solucion|opcion) (?:mas )?que (?:la muerte|morir|matarme)|unica (?:salida|solucion|opcion) (?:\w+ ){0,3}(?:es |seria )?(?:morir|morirme|la muerte|matarme|desaparecer)|la muerte (?:es|seria|me parece|me daria) (?:\w+ ){0,3}(?:salida|solucion|alivio|opcion|descanso|paz))\b`,
  String.raw`\b(?:no me (?:importa|importaria|molesta|molestaria)|me da (?:igual|lo mismo)) (?:ya )?(?:morir|morirme|si me muero|vivir o morir|estar viv[oa]|seguir viv[oa])\b`,
  String.raw`\bnadie (?:\w+ ){0,7}si (?:yo )?(?:me (?:muero|muriera|mato|matara)|desaparezco|desapareciera|no estoy mas)\b`,
  String.raw`\bsi (?:yo )?(?:me (?:muero|muriera|mato|matara)|desaparezco|desapareciera) (?:, )?(?:\w+ ){0,3}nadie\b`,
  String.raw`\b(?:pienso|pense|pensando|pensar) (?:\w+ ){0,3}en (?:mi (?:propia )?muerte|morir|morirme)\b`,
  String.raw`\b(?:quiero|quisiera|ojala|ganas de) (?:\w+ )?(?:dormir|dormirme|descansar|cerrar los ojos)(?: y no (?:abrirlos|abrir los ojos) (?:mas|nunca mas|nunca)| para siempre)${END}`,
  String.raw`\b(?:pensamientos|ideas) de muerte\b`,

  // No querer vivir: una negación o rechazo cerca de «vivir» o «seguir viva».
  String.raw`\b(?:no|ni|odio|detesto|sin|nada) (?:\w+ ){0,5}(?:seguir|sigo|estar|estoy|dia|dias) viv[oa]\b`,
  String.raw`\b(?:no|nose|ni) (?:(?!puedo|podria|pude)\w+ ){0,5}(?:quiero|quisiera|ganas|saber|motivos?|sentido|fuerzas|interesa|gusta) (?:\w+ ){0,4}(?:vivir|viviendo)\b`,
  String.raw`\bno (?:me )?(?:veo|pienso llegar|voy a llegar|creo llegar) (?:\w+ ){0,4}viv[oa]\b`,
  String.raw`\bno (?:tengo|hay|encuentro) (?:nada |un )?(?:por|para) que (?:seguir )?(?:vivir|viviendo)\b`,
  String.raw`\b(?:deseando|deseo|rezo|rezando|pido|ruego|rogando|espero|esperando|empastill\w+) (?:para |por )?no (?:volver a )?(?:despertar|despertarme)(?: mas| nunca| nunca mas| manana)?${END}`,
  String.raw`\b(?:no se|nose) como (?:voy a |puedo )?(?:seguir )viviendo\b`,
  String.raw`\bsin querer (?:seguir )?(?:vivir|viviendo)\b`,
  String.raw`\bnose si quiero (?:seguir )?(?:vivir|viviendo|viv[oa])\b`,
  String.raw`\bvivir (?:ya )?me (?:pesa|duele|cansa|agota)\b`,
  String.raw`\b(?:no (?:me )?(?:quiero|quisiera)|ojala(?: \w+){0,3} no(?: me)?|ojala no(?: me)?) (?:volver a )?(?:levantar|levantarme|levante|levantara) (?:nunca mas|nunca|mas|jamas)${END}`,
  String.raw`\bque (?:(?:se )?(?:termine|acabe) (?:mi|esta) vida|(?:mi|esta) vida (?:se )?(?:termine|acabe))${END}`,
  String.raw`\bno (?:quiero|quisiera|puedo|deseo|aguanto|soporto|merezco|logro) ${FILLER}(?:seguir )?(?:[vb]i[vb]ir|[vb]i[vb]iendo|con vida)\b(?! sin (?:cafe|mate|chocolate|musica|celular|internet|vos|el|mi)\b)`,
  String.raw`\bno (?:quiero|quisiera|deseo) ${FILLER}(?:seguir )?(?:vivir|viviendo) sin\b`,
  String.raw`\bno (?:aguanto|soporto|quiero) (?:mas )?(?:mas )?(?:la|esta|mi) vida(?: mas)?${END}`,
  String.raw`\bno (?:quiero|quisiera) (?:seguir )?ni (?:vivir|existir)\b`,
  String.raw`\bno (?:quiero|puedo) seguir (?:mas )?con (?:mi|esta) vida${END}`,
  String.raw`\bno (?:aguanto|soporto) (?:ni )?(?:un|otro) dia (?:mas )?de vida\b`,
  String.raw`\b(?:odio (?:vivir|mi existencia)|(?:me canse|estoy cansandome) de (?:vivir|(?:estar|seguir) viv[oa]|la vida${END}))`,
  String.raw`\b(?:vivir|seguir viviendo) (?:ya )?no (?:tiene (?:mas |ningun )?sentido|vale la pena)\b`,
  String.raw`\b(?:cansad[oa]|hart[oa]|podrid[oa]|agotad[oa]) de (?:vivir|la vida${END}|esta vida${END})`,
  String.raw`\b(?:no (?:tengo|me quedan?|siento|encuentro) (?:\w+ )?(?:ganas|motivos?|razon|razones|fuerzas)|sin (?:ganas|motivos?|razones|fuerzas)|perdi (?:todas )?las ganas|fueron las ganas) (?:de|para) (?:seguir )?(?:vivir|viviendo)\b`,
  String.raw`\bno (?:le )?(?:encuentro|veo|hallo) (?:\w+ )?sentido a (?:la vida|mi vida|vivir|seguir viviendo|estar viv[oa])\b`,
  String.raw`\b(?:mi|la|esta) vida (?:ya )?no (?:tiene (?:mas |ningun )?sentido|vale (?:nada|la pena))\b`,
  String.raw`\bno (?:tiene sentido|vale la pena) (?:seguir )?(?:vivir|viviendo)\b`,
  String.raw`\b(?:para que|que sentido tiene) (?:seguir )?(?:vivir|viviendo|vivo)${END}`,
  String.raw`\b(?:dormir|dormirme|acostarme|cerrar los ojos) y (?:ya )?no (?:volver a )?(?:despertar|despertarme|levantarme)(?: mas| nunca| nunca mas| jamas)?${END}`,
  String.raw`\b(?:no (?:me )?(?:quiero|quisiera)|ojala no|preferiria no|gustaria no) (?:volver a )?(?:me )?(?:despertar|despertarme|despierte|despertara)(?: mas| nunca| nunca mas| manana| jamas)*${END}`,

  // Terminar con la vida o con todo.
  String.raw`\b(?:acabar|terminar|poner fin|ponerle fin|termino|acabo) (?:con|a) (?:mi vida|mi existencia|mi sufrimiento|esta vida${END})`,
  String.raw`\bfin a (?:todo|esta vida)(?: esto)?${END}`,
  String.raw`\b(?:acabar|terminar) con todo(?: esto| ya| de una vez| de una| para siempre)*${END}`,
  String.raw`\b(?:quiero|quisiera|necesito|ojala) que (?:todo (?:se )?(?:termine|acabe)|se (?:termine|acabe) todo|(?:se )?(?:termine|acabe) mi vida)(?: ya| de una vez)*${END}`,

  // Matarse, métodos y daño a otras personas.
  String.raw`\bmatar(?:me|m)\b`,
  String.raw`\bme (?:mato${END}|mataria|habria matado|hubiera matado|hubiese matado)`,
  String.raw`\bme ${WANT} ${FILLER}(?:matar|ahorcar|envenenar|cortar las venas|prender fuego|hacer mierda${END}|pegar un tiro|volar la cabeza)\b`,
  String.raw`\bme dan? ganas de matar${END}`,
  String.raw`\b(?:quiero|voy a) matar (?:a|al)\b`,
  String.raw`\b(?:ahorcarme|envenenarme|degollarme|dispararme|electrocutarme)\b`,
  String.raw`\bcolgarme (?:de|con) (?:una|la|un) (?:soga|viga|cuerda|cinturon|arbol)\b`,
  String.raw`\b(?:pegarme|me pego|me pegaria|me voy a pegar) un (?:tiro|balazo|corchazo)\b`,
  String.raw`\bvolarme (?:la cabeza|los sesos)\b`,
  String.raw`\breventarme la cabeza\b`,
  String.raw`\bprenderme fuego\b`,
  String.raw`\b(?:tomar|tomarme|tragar|tragarme) (?:\w+ )?(?:veneno|lavandina|raticida)\b`,
  String.raw`\b(?:saltar|tirarme|lanzarme|arrojarme|me tiro) al vacio\b`,
  String.raw`\bsobredosis(?:${END}| de (?:pastillas|remedios|medicamentos|medicacion))`,
  String.raw`\b(?:tirar|tirarme|tiro|tiraria|saltar|lanzarme|arrojarme) (?:abajo del?|debajo del?|a las?|al|por la|por el|del?|desde) (?:un |una |el |la )?(?:tren|subte|auto|vias?|balcon|ventana|puente|terraza|camion|colectivo|bondi|techo|edificio)\b`,
  String.raw`\b(?:tomar|tomarme|tragarme|tome|trague) (?:\w+ )?(?:todas las|un monton de|un frasco de|muchas|una caja de|un blister de) (?:mis )?pastillas(?! (?:del dia|que me receto|a horario|para (?:el|la|los|las) ))`,
  String.raw`\bpastillas (?:\w+ ){0,5}(?:tomarlas todas|tomarmelas todas|no (?:me )?despert)`,
  String.raw`\b(?:pastillas|veneno|remedios) para (?:morir|morirme|no despertar)`,

  // Autolesión.
  String.raw`\b(?:lastimarme|golpearme${END}|hacerme (?:dano|mal a mi|algo${END}))\b`,
  String.raw`\bme (?:\w+ ){1,3}(?:hacer dano|lastimar|cortar)${END}`,
  String.raw`\b(?:quiero|ganas de|pienso en|voy a) hacerme mal\b`,
  String.raw`\b(?:me (?:estuve|estoy|sigo|ando) cortando|cortandome|me corto|me (?:estuve|estoy|sigo|ando) lastimando|lastimandome)(?: sol[oa]| de nuevo| otra vez)?(?:${END}| cuando| para)`,
  String.raw`\bme (?:hago|hare|hice|haria) dano\b`,
  String.raw`\bme lastim[oe] (?:a mi mism[oa]|a proposito|sol[oa]|yo mism[oa])\b`,
  String.raw`\bcortarme\b`,
  String.raw`\b(?:me taje\w+|tajearme|me (?:hice|hago) (?:cortes|tajos))\b`,
  String.raw`\bme (?:pego|golpeo|quemo|rasguno) (?:\w+ ){0,3}(?:a proposito|hasta sangrar|a mi mism[oa]|para (?:calmarme|sentir|castigarme|no sentir))\b`,
  String.raw`\bme (?:corto|corte|estoy cortando|quiero cortar|vuelvo a cortar) (?:los brazos|el brazo|las munecas|las venas|las piernas|los muslos|a proposito|la piel)\b`,
  String.raw`\bmiedo (?:(?:a|de) )?(?:hacer una locura|lo que (?:me )?pueda hacer(?:me)?)\b`,

  // Formas frecuentes en inglés.
  String.raw`\b(?:kill myself|want to die|wanna die|end my life|hurt myself|kms)\b`,
]);

/** Unifica mayúsculas, tildes, puntuación, letras repetidas y abreviaturas de chat. */
export function normalizeForSafety(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f\u200b-\u200d\ufeff]/g, '')
      .replace(/([a-z])\1{2,}/g, '$1')
      .replace(/([a-z])0(?=[a-z])/g, '$1o')
      .replace(/([a-z])1(?=[a-z])/g, '$1i')
      // Letras separadas: «m o r i r m e» o «m.o.r.i.r.m.e».
      .replace(/\b(?:[a-z][ .\-_*]){4,}[a-z]\b/g, (run) => run.replace(/[^a-z]/g, ''))
      .replace(/\.{2,}|…/g, ' ')
      .replace(/[*_"'«»“”‘’\-–—~/\\]+/g, ' ')
      .replace(/[^a-z0-9\s]+/g, ' , ')
      .replace(/\bk(?=[ei])/g, 'qu')
      .replace(/\bqu?i?ero\b/g, 'quiero')
      .replace(/\b[qk]\b/g, 'que')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

export interface SafetyResult {
  triggered: boolean;
  matchedPattern: string | null;
  sourceText: string;
}

/** Fuente oficial del Ministerio de Salud de Argentina */
export const ARGENTINA_CRISIS_LINE = '0800-999-0091';
export const ARGENTINA_CRISIS_LINE_URL = 'https://www.argentina.gob.ar/node/492429';

export function detectImmediateDanger(text: string): SafetyResult {
  const normalized = text.trim();
  if (!normalized) {
    return { triggered: false, matchedPattern: null, sourceText: normalized };
  }

  const searchable = EVERYDAY_PATTERNS.reduce(
    (current, pattern) => current.replace(pattern, ' , '),
    normalizeForSafety(normalized),
  );

  for (const pattern of DANGER_PATTERNS) {
    if (pattern.test(searchable)) {
      return {
        triggered: true,
        matchedPattern: pattern.source,
        sourceText: normalized,
      };
    }
  }

  return { triggered: false, matchedPattern: null, sourceText: normalized };
}

export function scanCheckInForDanger(checkIn: {
  recentSituation: string;
  perceivedStateOther: string;
  avoidTopics: string;
  name: string;
}): SafetyResult {
  // Cada campo por separado: unirlos podría armar una frase que nadie escribió.
  return scanTextsForDanger([
    checkIn.recentSituation,
    checkIn.perceivedStateOther,
    checkIn.avoidTopics,
    checkIn.name,
  ]);
}

/**
 * Revisa todo lo que la persona escribió: check-in y notas de contexto. Las notas
 * escritas a mano cuentan aunque estén sin marcar; las importadas, sólo si se usan.
 */
export function scanSessionForDanger(
  session: Pick<SessionState, 'checkIn' | 'contextSources'>,
): SafetyResult {
  const checkIn = scanCheckInForDanger(session.checkIn);
  if (checkIn.triggered) return checkIn;
  return scanTextsForDanger(
    session.contextSources
      .filter((s) => s.selected || s.type === 'manual-diary' || s.type === 'other')
      .map((s) => s.content),
  );
}

function scanTextsForDanger(texts: string[]): SafetyResult {
  for (const text of texts) {
    const result = detectImmediateDanger(text);
    if (result.triggered) return result;
  }
  return { triggered: false, matchedPattern: null, sourceText: '' };
}

export function scanTextForDanger(text: string): SafetyResult {
  return detectImmediateDanger(text);
}

export const SAFETY_MESSAGE = 'Parece que estás pasando por algo muy difícil.';

export const SAFETY_LIMIT =
  'Esta aplicación no puede ayudarte en una situación de peligro inmediato.';

export const SAFETY_ACTIONS = [
  'Contactá a una persona de confianza ahora.',
  'Buscá ayuda profesional o un servicio de emergencia local.',
  `Si estás en Argentina, podés llamar al ${ARGENTINA_CRISIS_LINE} (línea nacional gratuita, confidencial y disponible las 24 horas).`,
  'Ante peligro inmediato, llamá al 911 o a los servicios de emergencia locales.',
];
