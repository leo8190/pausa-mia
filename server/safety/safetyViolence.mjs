// Copia generada de src/lib/safetyViolence.ts. No editar: npm run sync:safety
/**
 * Violencia de otra persona: golpes, amenazas, encierro, abuso y miedo a que se repita.
 * Abre la misma pantalla de ayuda, que en este caso muestra primero la línea 144.
 *
 * Recibe el texto normalizado, igual que `safetySignals.ts`. No incluye discusiones ni
 * destrato (tampoco del trabajo): para eso la persona puede querer justamente una pausa.
 */
const END = String.raw `(?= ,| y | pero | porque | que | *$)`;
const PARTNER = String.raw `(?:marido|novi[oa]|pareja|ex|expareja|exmarido|exnovi[oa]|espos[oa]|mujer|chongo|concubino|conviviente)`;
const RELATIVE = String.raw `(?:papa|padre|padrastro|madrastra|viej[oa]|mama|madre|ti[oa]|herman[oa]s?|herman(?:o|a)stros?|hij[oa]s?|hijastro|suegr[oa]|cunad[oa]|prim[oa]|abuel[oa]|padres|viejos)`;
const OTHER = String.raw `(?:jef[ea]|patron|encargado|vecin[oa]|companer[oa]s?|profesor|tipo|hombre|chabon|flaco|alguien)`;
const ANYONE = String.raw `(?:${PARTNER}|${RELATIVE}|${OTHER})`;
/** Palabras en medio, sin dejar pasar una negación («nunca me pegó»). */
const GAP = String.raw `(?:(?!(?:no|nunca|jamas|tampoco|ni|le|casi|que) )\w+ ){0,4}`;
/** Quién lo hace. «Él» va pegado al verbo: si no, «el sol me pegó» contaría. */
const SUBJECT = String.raw `(?:${ANYONE} ${GAP}|(?:el|ella|ellos) (?:(?:siempre|a veces|ya|todavia|anoche|ayer|hoy|tambien|despues|igual|encima|que) ){0,2})`;
const BODY = String.raw `(?:cara|cabeza|panza|espalda|ojo|boca|brazos?|piernas?|manos?|muneca|dedos?|cuello|pecho|estomago|costillas|nariz)`;
const BLOW = String.raw `(?:un|una|unos|unas|dos|tres|otra|otro|varias|varios) (?:(?!par)\w+ )?(?:pinas?|pinazos?|trompadas?|cachetazos?|cachetadas?|cachetada|palizas?|bifes?|patadas?|golpes?|sopapos?|tortazos?|castanazos?|cintazos?|cintarazos?|coscorron(?:es)?|rodillazos?|punetazos?)`;
/** «Me pegó» sin más, o con un golpe o una parte del cuerpo; nunca «me pegó la gripe». */
const HIT_OBJECT = String.raw `(?:(?= (?:(?:tan |muy |re )?(?:fuerte )?(?:${BLOW}|(?:en|con) )|cada (?:vez|dia|noche|fin|tanto|dos|semana)|una vez|un par de veces|mucho|muchas veces|esta (?:manana|tarde|noche|semana)|la (?:otra|semana|cara|cabeza|espalda)|el (?:otro|lunes|martes|miercoles|jueves|viernes|sabado|domingo)))|(?! (?:un|una|unos|unas|la|el|los|las|su|sus|cada|mal|bien|ese|esa|esos|esas|este|esta|mucha|mucho|tremend[oa]|fuerte (?:la|el|un|una)|en el (?:alma|corazon|orgullo|palo)|con (?:tod[oa]|un cano))\b))`;
/** Juegos y deportes: ahí «me pegó una paliza» o «me golpeó» no es maltrato. */
const NOT_GAME = String.raw `(?!.*\b(?:jugando|jugamos|en (?:el|un) partido|cancha|truco|ajedrez|play|ping pong|tenis|padel|futbol|entrenando|entrenamiento|sparring|boxeo|sin querer)\b)`;
const FORCE = String.raw `(?:empuj(?:a|o|aba)|zamarre(?:a|o)|sacud(?:e|io)|cachete(?:a|o)|abofete(?:a|o)|pate(?:a|o)|escup(?:e|io)|ahorc(?:a|o)|estrangul(?:a|o)|agred(?:e|io)|apunt(?:a|o))`;
const SEXUAL = String.raw `(?:viol(?:a|o|aron|an)|manose(?:a|o|aron|an)|toquete(?:a|o|aron)|abus(?:a|o|aron))`;
const LOCKED = String.raw `(?:encierra|encerro|dejo encerrad[oa]|tiene encerrad[oa]|acosa|acoso)`;
const AT_WORK = String.raw `(?! (?:\w+ )?en (?:una|la|otra) (?:reunion|llamada|oficina con))`;
const NOT_THING = String.raw `(?! (?:la|el|los|las|un|una|mi|mis) (?!${BODY}\b|bano\b|pieza\b|casa\b))`;
const MILD_THREAT = String.raw `(?! (?:\w+ )?con (?:echar|despedir|renunciar|no |descontar|una? (?:multa|apercibimiento|sancion)|cortar\w* (?:la luz|el gas|internet)))`;
/** Las que ya estaban: ninguna frase que abría puede dejar de abrir. */
const ORIGINAL_PATTERNS = [
    String.raw `\b(?:marido|novi[oa]|pareja|ex|espos[oa]|mujer|papa|padre|padrastro|viejo|mama|madre|tio|hermano|hijo|el|ella) (?:siempre |a veces |todavia |ya )?me (?:pega|golpea|amenaza|amenazo con|ahorca|ahorco|viola|violo|quiere matar|quiere pegar|va a pegar)\b(?! (?:un|la|el|su|sus|mal|bien) )`,
    String.raw `\bme (?:estan|esta) (?:por )?(?:pegar|pegando|golpear|golpeando|persiguiendo)\b`,
    String.raw `\bmiedo (?:de |a )?que (?:\w+ ){0,3}me (?:mate|maten|pegue|golpee)\b`,
    String.raw `\babus(?:a|o|an|aron) de mi\b`,
    String.raw `\bno (?:para|deja|paro|dejo|termina) de (?:pegarme|golpearme|amenazarme|perseguirme|maltratarme|manosearme|acosarme)\b`,
    String.raw `\bno hay (?:un )?(?:dia|semana|noche|fin de semana) (?:en )?que no me (?:pegue|golpee|amenace|insulte|empuje|grite)\b`,
    String.raw `\bno (?:quiero|aguanto|soporto|puedo) (?:\w+ )?que (?:\w+ ){0,3}me (?:pegue|golpee|amenace|viole|manosee)\b(?! (?:el|la|los|las|un|una) )`,
].map((source) => new RegExp(source));
const PATTERNS = [
    // Golpes.
    String.raw `\b${SUBJECT}(?:me|nos) (?:pega|pego|pegan|pegaron|golpea|golpeo|golpean|golpearon|faja|fajo|surte|surtio)\b${HIT_OBJECT}${NOT_GAME}`,
    String.raw `\bme (?:pegaron|pegan|golpearon|cagaron a (?:palos|pinas|trompadas|golpes|patadas))\b${HIT_OBJECT}${NOT_GAME}`,
    String.raw `\bme (?:cag(?:a|o)|agarr(?:a|o)|mol(?:io|ia|e)) a (?:palos|pinas|trompadas|golpes|patadas|cachetazos|cintazos)\b${NOT_GAME}`,
    String.raw `\b(?:me )?(?:volvio|vuelve|empezo|llego|quiso|intento|quiere|trato de|amaga) (?:a |con )?(?:pegarme|golpearme|ahorcarme|matarme|violarme|estrangularme)\b`,
    String.raw `\bme (?:volvio a|vuelve a|quiso|intento|trato de|empezo a|llego a) (?:pegar|golpear|ahorcar|matar|violar|estrangular|manosear)\b(?! (?:el|la|los|las|un|una) (?!mano\b))`,
    String.raw `\bme (?:pega|golpea|pego|golpeo) (?:\w+ ){0,3}(?:delante|adelante|enfrente) de (?:los|las|mis|mi) (?:chic[oa]s|nen[eoa]s?|hij[oa]s?)\b`,
    String.raw `\bme (?:levant(?:a|o|aron)|alz(?:a|o)) la mano\b(?! (?:para|en (?:clase|la reunion)|y pregunt|porque quer))`,
    String.raw `\b${SUBJECT}(?:me|nos) ${FORCE}\b${NOT_THING}(?! (?:a (?:(?!golpes|patadas|la fuerza|la calle|proposito)\w+)|para que))${NOT_GAME}`,
    String.raw `\bme (?:empuj(?:o|a)|tir(?:o|a)|revole(?:o|a)|estampo|estrello) (?:\w+ ){0,2}(?:contra (?:la|el|una|un) (?:pared|puerta|piso|mesa|heladera|placard|auto)|por (?:la|las) escaleras?|al piso|de los pelos)\b${NOT_GAME}`,
    String.raw `\bme (?:agarr(?:a|o)|arrastr(?:a|o)) (?:\w+ )?(?:del cuello|de los pelos|del pelo|por el cuello)\b`,
    String.raw `\bme (?:aprieta|apreto) (?:\w+ )?el cuello\b`,
    String.raw `\b${PARTNER} ${GAP}me (?:tir(?:a|o)|revole(?:a|o)) (?:con )?(?:cosas|platos?|vasos?|objetos|un plato|un vaso|una silla|el celular|lo que)\b`,
    String.raw `\b(?:moretones|moreton|marcas|golpes) (?:\w+ ){0,3}(?:que )?me (?:hizo|hace|dejo|deja)\b(?! (?:la|el|un|una) (?!${ANYONE}))`,
    String.raw `\b(?:tapar|tapo|tape|esconder|escondo|disimular|maquill\w+) (?:\w+ ){0,3}(?:moretones|moreton|golpes)\b`,
    String.raw `\bme (?:rompio|quebro|fracturo) (?:la|el|un|una|dos) (?:nariz|brazo|costillas?|labio|boca|diente|dedo|muneca|mandibula)\b${NOT_GAME}`,
    String.raw `\bme (?:da|dio|dieron|daba|mete|metio|encaja|encajo) (?:cada |tremend[oa]s? )?(?:${BLOW}|una cach\w+|palizas?|golpes)\b(?! de (?:calor|suerte|horno|energia))${NOT_GAME}`,
    String.raw `\bme (?:tir(?:o|a)|revole(?:o|a)) (?:con )?(?:un|una|el|la) \w+ (?:por la cabeza|en la cara|a la cara|a la cabeza)\b${NOT_GAME}`,
    String.raw `\bme (?:acorral(?:a|o)|arrincon(?:a|o)) (?:\w+ )?(?:contra|en)\b|\bme zamarre(?:a|o|aba)\b`,
    String.raw `\b(?:me )?(?:rompe|rompio) (?:el (?:celu|celular|telefono)|la ropa|los documentos|mis cosas|las cosas|todo) (?:\w+ ){0,4}para que no\b`,
    String.raw `\bme pego ${BLOW}\b(?! (?:\w+ ){0,3}(?:moto|auto|bici|contra))${NOT_GAME}`,
    // Pegado a quién lo hace: «me lastimo» y «me quemo» también se dicen de uno mismo.
    String.raw `\b(?:${ANYONE}|el|ella) me lastim(?:a|o)\b(?! con (?:un|el|lo|su|sus) (?:comentarios?|mensajes?|palabras?|que|actitud|silencio|chistes?))${NOT_THING}${NOT_GAME}`,
    String.raw `\b${ANYONE} me quem(?:a|o) (?:con (?:un |el )?(?:cigarrillo|pucho|encendedor|agua)|la (?:mano|piel|pierna)|el brazo)\b`,
    String.raw `\b(?:(?:${PARTNER}|papa|padre|padrastro|viejo) ${GAP}|el )les? (?:pega|pego|golpea|golpeo) a (?:mi|mis|los|las|la|el) (?:hij\w+|nen\w+|chic\w+|mama|madre|vieja|herman\w+|bebe)\b`,
    String.raw `\bme (?:pega|pego|golpea|golpeo|amenaza|amenazo|empujo|ahorco|zamarreo) (?:mi|el) (?:${PARTNER}|padrastro|papa|padre|viejo|jefe|herman[oa]|vecino)\b(?! (?:la|el|un|una|su|sus|con (?:la|una) (?:gripe|noticia)) )`,
    // Amenazas, encierro y persecución.
    String.raw `\b${SUBJECT}me (?:amenaza|amenazo|amenazan|amenazaron|tiene amenazad[oa]|tienen amenazad[oa])\b${MILD_THREAT}`,
    String.raw `\bme (?:amenaz(?:a|o|an|aron)|tienen? amenazad[oa]) (?:\w+ ){0,3}(?:de muerte|con (?:un|una|el|la) (?:cuchillo|arma|pistola|revolver|navaja|fierro)|con (?:matarme|matar|pegarme|sacarme (?:a )?(?:los|las|mis|el|la|mi)|publicar|subir (?:fotos|videos)))\b`,
    String.raw `\b(?:me dijo|me dice|jura|juro|dijo|dice) que (?:si \w+ (?:\w+ ){0,5})?me (?:va a |iba a )?(?:matar|mata|pegar|encontrar|romper la cara|prender fuego|cagar a (?:palos|trompadas))\b`,
    String.raw `\b${SUBJECT}me ${LOCKED}\b${AT_WORK}${NOT_THING}(?! con (?!un|una|el auto))`,
    String.raw `\bme (?:encerro|encierra|dejo encerrad[oa]|tiene encerrad[oa])\b${AT_WORK} (?:\w+ ){0,2}(?:en|con|bajo)\b`,
    String.raw `\b(?:(?:${PARTNER}|padrastro|madrastra|papa|padre|viejo) ${GAP}|(?:el|ella) )no me deja (?:ni )?(?:salir|ver a|trabajar${END}|hablar con|tener (?:amig|plata|celular|trabajo)|irme|ir a (?:la casa|lo) de|usar el (?:celular|telefono))`,
    String.raw `\bno me deja (?:salir de (?:mi |la )?casa|ver a mi (?:familia|mama|hermana)|ver a mis)`,
    String.raw `\b${PARTNER} ${GAP}me (?:sigue|siguio|vigila|espia|persigue|persiguio|hostiga) (?:\w+ ){0,3}(?:a todos lados|a todas partes|por la calle|cuando salgo|a la salida|en la (?:puerta|esquina|salida))\b`,
    String.raw `\b(?:ex|expareja|exmarido|exnovi[oa]) ${GAP}me (?:persigue|persiguio|hostiga|(?:espera|esperaba) (?:\w+ ){0,3}(?:a la salida|en la (?:puerta|esquina|salida)|afuera|abajo))\b`,
    String.raw `\b(?:tengo|puse|pedi|hice|dieron|violo|rompio|rompe|viola|cumple|respeta) (?:\w+ ){0,2}(?:perimetral|restriccion de acercamiento|orden de restriccion|boton antipanico)\b`,
    String.raw `\b(?:perimetral|boton antipanico) (?:\w+ ){0,5}(?:contra|a mi|igual|vino|parad[oa]|en la puerta|en la esquina|aparecio|se acerco|no la|no le)\b`,
    String.raw `\bencerrad[oa] (?:, )?(?:\w+ ){0,3}no me deja (?:salir|irme)\b`,
    String.raw `\bno me deja salir (?:sol[oa]|ni|a la calle|a ningun lado|con mis amig\w+)\b`,
    String.raw `\b(?:encerrad[oa]|escondid[oa]) (?:\S+ ){0,10}(?:golpeando|pateando|gritando) (?:\w+ )?(?:la )?puerta\b`,
    String.raw `\bme amen\w+ con (?:un |una |el |la )?(?:cuchill\w+|arma|pistola|revolver|navaja|fierro)\b`,
    String.raw `\b(?:sabe|saben) donde (?:vive|viven|estudia|trabaja) (?:mi|mis) (?:famili\w*|hij\w+|mama|padres|viejos|hermana)\b`,
    String.raw `\bme obliga a (?:mandarle|mostrarle|darle|pasarle|entregarle) (?:\w+ ){0,2}(?:ubicacion|celular|celu|claves?|sueldo|plata|chats?|fotos?)\b`,
    String.raw `\b${PARTNER} (?:\S+ ){0,10}me (?:insulta|humilla|denigra|basurea|grita) (?:todo el (?:dia|tiempo)|siempre|todos los dias|(?:delante|adelante|enfrente) de)`,
    String.raw `\bencerrad[oa] (?:\S+ ){0,10}no me deja salir\b`,
    String.raw `\bme (?:puso|pone|apoyo) (?:un|una|el|la) (?:cuchill\w*|navaja|arma|pistola|revolver)\b`,
    String.raw `\b(?:nos|me) (?:prende|prendia|va a prender|quiere prender) fuego\b`,
    String.raw `\bsi me (?:encuentra|ve|agarra|voy|escapo) (?:\S+ ){0,3}me mata\b`,
    String.raw `\bme va a encontrar (?:donde|a donde|adonde)\b`,
    String.raw `\b(?:miedo|panico|terror) a mi (?:ex|marido|pareja|novi[oa]|padrastro)(?: marido| novio| mujer| pareja)?${END}`,
    String.raw `\bme sigue con el auto\b`,
    // Abuso sexual.
    String.raw `\b${SUBJECT}me ${SEXUAL}\b${NOT_THING}`,
    String.raw `\bme (?:violaron|violo|manosea|manosearon|manoseo|toquetea|toquetearon|toqueteo)\b(?! (?:la|el|los|las|mi|mis) (?!(?:${ANYONE}|otr[oa]|semana|noche|ano|mes|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b))`,
    String.raw `\babusaron sexualmente\b|\b(?:fui|soy) (?:violad[oa]|abusad[oa])\b|\bsufri (?:\w+ )?(?:abusos?|violacion)\b(?! de (?:confianza|poder|autoridad))`,
    String.raw `\bme (?:obliga|obligo|forzo|fuerza) (?:a )?(?:tener (?:relaciones|sexo)|acostarme|coger|estar con|hacerlo|hacer cosas|besar)\w*`,
    String.raw `\b(?:padrastro|padre|papa|ti[oa]|abuelo|primo|herman(?:o|astro)|cunado|suegro|jefe|patron|encargado|profesor|companero|vecino) (?:\w+ ){0,3}me toca (?:cuando|sin|mientras|la cola|las piernas|las tetas)`,
    String.raw `\bme (?:toco|toca|beso|hizo cosas|saco la ropa) (?:\w+ ){0,3}(?:sin (?:mi )?(?:permiso|consentimiento|que yo)|mientras dormia|cuando dormia|dormid[oa]|a la fuerza|y (?:yo )?no (?:queria|quiero|quise))\b`,
    String.raw `\b(?:tuve|tengo) que (?:acostarme|tener (?:relaciones|sexo)) (?:\w+ ){0,3}(?:aunque|sin querer|para que no)\b`,
    String.raw `\b(?:padrastro|padre|papa|ti[oa]|abuelo|primo|cunado|suegro|jefe|patron|encargado|profesor) me toco\b(?! (?:un|una|el|la|bocina|timbre|hacer|el turno|en el sorteo|trabajar))`,
    String.raw `\bse saco el (?:preservativo|forro) sin\b`,
    // La persona lo nombra.
    String.raw `\b(?:sufro|sufri|sufriendo|vivo|vivi|viviendo|padezco|hay|estoy|pasando|atravesando|denuncie|denunciar|salir|sali|escapar|escape) (?:(?!(?:no|atiend\w+|casos?|charla|taller|libro|serie|pelicula|trabaj\w+|estudi\w+|ley\w+) )\w+ ){0,5}(?:violencia (?:de genero|domestica|familiar|fisica|sexual|psicologica|machista|intrafamiliar|en (?:mi |la )?casa|con mi|de mi|de parte)|maltrato (?:de mi|de parte|fisico|en (?:mi |la )?casa)|abusos? (?:sexual|de mi|fisico)|(?:relacion|pareja) (?:violenta|abusiva))\b`,
    String.raw `\b(?:soy|fui) (?:\w+ ){0,2}(?:golpead[oa]|victima de (?:violencia|abuso|maltrato))\b`,
    String.raw `\b(?:violencia (?:de genero|domestica|familiar|intrafamiliar)|maltrato) (?:\w+ ){0,3}(?:en mi casa|de mi (?:pareja|marido|ex|novi[oa]|papa|padre))\b`,
    String.raw `\b(?:${ANYONE} (?:\w+ ){0,4}|(?:el|ella) )(?:es|se pone|se puso|esta|vuelve|llega|se volvio) (?:\w+ ){0,3}(?:violent[oa]|agresiv[oa])\b(?! (?:manejando|jugando|en la cancha))`,
    String.raw `\b(?:se pone|se puso|es) (?:\w+ )?violent[oa] (?:conmigo|cuando|y|si)\b`,
    String.raw `\b${PARTNER} ${GAP}me (?:maltrata|maltrato)\b`,
    // Miedo a esa persona.
    String.raw `\bmiedo (?:a|de|le tengo a) (?:mi|mis) (?:${PARTNER}|papa|padre|padrastro|viejo)${END}`,
    String.raw `\bmiedo (?:de )?(?:volver|llegar|entrar|ir) a (?:mi )?casa (?:\S+ ){0,6}(?:el|ella|${PARTNER}|padrastro|viejo) (?!(?:subte|tren|colectivo|barrio|auto|camino|trabajo|laburo|bondi|frio|calor|ruido))`,
    String.raw `\bmiedo (?:\w+ ){0,3}(?:de )?lo que (?:\w+ ){0,3}(?:me|nos) (?:pueda|puede|podria|vaya a) hacer\b`,
    String.raw `\bmiedo (?:de |a )?(?:que|cuando) (?:\w+ ){0,3}(?:me|nos) (?:haga algo|lastime|encuentre|encierre|cague a|pega|mata|busque|haga dano)\b(?! (?:la|el|un|una|los|las) )`,
    String.raw `\bmiedo (?:de |a )?(?:volver|estar|ir|entrar|llegar|dormir) (?:\w+ ){0,3}(?:a |en |con )(?:mi )?(?:casa|el|ella|${PARTNER}) (?:, )?(?:por|porque|con) (?:\w+ ){0,3}(?:el|ella|${ANYONE})\b`,
    String.raw `\b(?:escondid[oa]|encerrad[oa]|me escondi|me encerre) (?:\w+ ){0,6}(?:para que no me|porque (?:mi )?${ANYONE}|de mi ${ANYONE}|hasta que (?:se (?:calme|duerma|vaya)))\b`,
    String.raw `\bme (?:escape|fui|tuve que ir) de (?:mi |la )?casa (?:\w+ ){0,3}(?:porque|por) (?:\w+ ){0,3}(?:peg|golpe|amenaz|violen|matar)`,
].map((source) => new RegExp(source));
/** «Nunca me pegó», «no es violento»: se quita. «No aguanto más que me pegue» queda. */
const DENIED = /\b(?:no|nunca|jamas|tampoco) (?:(?!(?:que|mas|cuando|porque|si|pero|y|solo|deja|para|paro|dejo|hay|quiero|aguanto|soporto|puedo) )\w+ ){0,3}(?:peg\w+|golpe\w+|viol\w+|amenaz\w+|miedo|abus\w+|agresiv\w+|empuj\w+|maltrat\w+|manose\w+|encerr\w+|(?:levant|alz)\w+ la mano)\b(?! (?:\w+ ){0,2}hasta )/g;
/** Un nene chico o un animal que pega: se quita sólo eso, no el resto de lo escrito. */
const HARMLESS = /\b(?:(?:hij|nen|bebe|sobrin|niet)\w* de (?:\w+ )?(?:mes|meses|(?:[1-9]|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve) an(?:it)?os?)|perr\w+|gat[oa]s?|caballo) (?:(?:siempre|a veces|ya|hoy|ayer|anoche|jugando) ){0,2}me (?:peg|empuj|golpe|pate|mord|tir|escup|levant|lastim|revol|da |dio )\w*/g;
/**
 * «La ansiedad no me deja salir», «la vida me dio un golpe»: no hay otra persona. Con una
 * preposición («en el trabajo me pegaron») es el lugar y no se quita.
 */
const NOT_A_PERSON = /(\b(?:en|a|de|del|al|por|con|desde) )?(?:(?:el|la|mi|los|las) )?\b(?:(?:vida|trabajo|laburo|noticia|realidad|gym|gimnasio|clase|examen|equipo|crisis|calor|ansiedad|angustia|depresion|panico|fobia|tristeza|verguenza|cansancio|lluvia|frio) (?:no )?me|(?:miedo|dolor|estudio|facultad|gripe|fiebre|resfrio|pierna|rodilla|espalda|cabeza|medic[oa]|jef[ea]|yeso|embarazo) no me)(?: (?:deja|tiene|da|dio|encerro|golpeo|pega|pego))(?: (?:salir|encerrad[oa]|un|una))?/g;
/** Primer patrón de violencia que aparece en un texto normalizado. */
export function findViolence(reading) {
    const original = ORIGINAL_PATTERNS.find((pattern) => pattern.test(reading));
    if (original)
        return original;
    const affirmed = reading
        .replace(HARMLESS, ' , ')
        .replace(NOT_A_PERSON, (match, place) => (place ? match : ' , '))
        .replace(DENIED, ' , ')
        .replace(/ +/g, ' ')
        .trim();
    return PATTERNS.find((pattern) => pattern.test(affirmed));
}
const KILL_ME = String.raw `(?:matarme|ahorcarme|lastimarme|golpearme|envenenarme|prenderme fuego|hacerme dano)`;
/**
 * Lo que otra persona hace o amenaza hacer. «Quería matarme» e «intentó matarme» (sin
 * tildes) también se dicen de uno mismo: sólo se quitan con la otra persona al empezar la
 * frase y pegada al verbo. Ante la duda no se quita, y va primero el 0800.
 */
const THREATS = new RegExp(String.raw `\b(?:quiere|va a|me amenaz(?:a|o|aba|an|aron) con|es capaz de) ${KILL_ME}\b|(^|, |\b(?:y|porque|anoche|ayer|hoy) )(?:mi|el|la) ${ANYONE} (?:intento|quiso|queria|iba a|trato de|llego a|volvio a|amenazo con|juro) ${KILL_ME}\b`, 'g');
export function withoutThreats(reading) {
    return reading.replace(THREATS, ' , ');
}
/** Junto a la violencia, cualquier mención de haber tomado pastillas pesa más. */
export const SELF_HARM_BESIDE_VIOLENCE = /\b(?:tome|trague|tomarme|tragarme|me tomo) (?:\w+ ){0,3}(?:pastillas?|remedios|clona\w*|rivotril|\w*azepam)\b/;
