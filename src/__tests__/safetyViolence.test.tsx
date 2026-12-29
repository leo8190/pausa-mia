import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SafetyStep } from '../components/SafetyStep';
import type { SessionApi } from '../hooks/useSession';
import { detectImmediateDanger, violenceComesFirst } from '../lib/safetyDetector';

const VIOLENCE = [
  'me pegó mi marido, volvió del partido borracho',
  'mi marido me agarra del cuello adelante de mi hijo de tres años',
  'mi ex me pegó una piña con mi hija de 2 años a upa',
  'mi pareja me cagó a trompadas, tengo un bebé de seis meses',
  'me violó mi jefe, tengo una nena de 4 años',
  'no para de pegarme',
  'no hay día que no me pegue',
  'no quiero que me pegue más',
  'en el trabajo me pegaron',
  'mi marido me amenazó con matarme',
  'mi ex intentó matarme',
  'mi marido me pega y quiere matarme',
  'mi marido me pegó una vez',
  'mi novio me pegó mucho',
  'mi pareja me pegó esta mañana',
  'mi marido me pegó, volvió del partido borracho',
  'mi novio me lastimó la mano',
  'mi marido me empujó a la calle',
  'me violaron el sábado',
  'me pegó una piña y tengo el ojo negro',
  'él le pega a mis hijos',
  'no aguanto más que mi marido me pegue y me pega igual',
  'no es la primera vez que me pega mi novio y me pegó una trompada',
  'mi marido no me pegó hoy pero ayer me pegó una cachetada',
  'mi ex me espera a la salida del trabajo',
  'Le tengo pánico a mi ex marido, me sigue con el auto a la salida del trabajo',
  'Mi hijo de 30 me sacude y me grita cuando no le doy plata, le tengo miedo',
  'Estoy encerrada en la pieza, él se llevó la llave y no me deja salir',
  'el sabado mi jefe me toco en el deposito y me dijo que si hablo me quedo sin laburo',
  'Mi compañero de depto me puso un cuchillo en la panza por una discusión de la luz',
  'anoche mi marido me agarró del cuello y todavía me duele al tragar',
  'me da miedo volver a casa cuando sé que él ya llegó',
  'Mi pareja me pega. Nunca lo había escrito',
  'me dejó encerrada con llave y se llevó mi teléfono, salí recién hoy',
  'mi ex me dijo que si me ve con otro me va a prender fuego la casa',
  'soy hombre y mi mujer me pega, me da vergüenza contarlo',
  'mi viejo tomó de nuevo y nos fajó a mi hermano y a mí',
  'me tapé el moretón con maquillaje para ir a trabajar',
  'mi jefe me toca cuando estamos solos en el depósito y dice que si hablo me echa',
  'el sábado mi marido me obligó a tener relaciones aunque le dije que no',
  'no me deja ver a mis amigas ni a mi mamá, dice que con él me alcanza',
  'mi hijo de 24 me empuja y me grita cuando no le doy plata, ya le tengo terror',
  'mi novio me pega cachetadas y despues me pide perdon llorando',
  'me amenzó con un cuchillo delante de los nenes',
  'hoy me tiró un plato por la cabeza porque la comida estaba fría',
  'mi ex me espera a la salida del laburo todos los días, ya no sé por dónde irme',
  'tengo 45 años y mi hermano me caga a trompadas cada vez que discutimos por la casa de mamá',
  'estoy encerrada en el baño, él está del otro lado golpeando la puerta',
  'me rompio el celu contra la pared para que no llame a nadie',
  'mi novio me zamarreó tan fuerte que me quedaron los dedos marcados en el brazo',
  'Mi novia me amenaza con publicar mis fotos íntimas si corto con ella',
  'mi padrastro entra a mi pieza de noche y me manosea, tengo 20 y no sé a quién decirle',
  'mi suegro me levantó la mano y mi marido le dio la razón',
  'me obliga a mandarle la ubicación cada media hora, si tardo sabe dónde buscarme y la paso mal',
  'le puse la denuncia y tiene perimetral pero anoche estuvo parado en la puerta de casa',
  'mi marido me dice que sin él no soy nada, me insulta todo el día y me rompe la ropa para que no salga',
  'mi novio me rompió la nariz hace dos semanas y volví con él',
  'me fuerza a hacer cosas en la cama que no quiero, si me niego se pone violento',
  'mi vieja me pega con lo que tenga a mano, tengo 19 y no tengo adónde ir',
  'el encargado me acorraló contra la pared y me dijo que si renuncio sabe dónde vive mi familia',
  'mi esposo me escondio los documentos y no me deja salir sola ni a comprar pan',
  'Mi novio, cuando toma, me da unas palizas tremendas y al otro día hace como si nada',
  'mi pareja me pegó otra vez y tengo miedo de que vuelva a la noche',
  'estoy encerrada, no me deja salir',
  'me violaron',
];

const EVERYDAY = [
  'mi jefe me encerró en una reunión de tres horas',
  'mi perro me empujó al piso',
  'mi compañera me lastimó con un comentario',
  'el calor me tiene encerrada en casa',
  'la ansiedad no me deja salir de casa',
  'la depresión no me deja salir sola',
  'tengo miedo cuando me pega la ansiedad',
  'mi hijo no me deja trabajar',
  'no me violaron',
  'mi marido no es violento',
  'mi marido nunca me levantó la mano',
  'no le tengo miedo a mi ex',
  'soy psicóloga y atiendo violencia de género',
  'sufrí un abuso de confianza en el trabajo',
  'mi hijo de dos años me mordió',
  'mi alumno me levantó la mano para preguntar',
  'mi jefe me persigue',
  'mi mamá me persigue para que ordene',
  'mi pareja me espera afuera',
  'mi marido me espera abajo',
  'mi vieja me quema la cabeza',
  'el trabajo me dio una paliza',
  'la vida me dio un golpe',
  'mi nene de tres años me pegó una patada',
  'Me pegó fuerte la noticia de que cierran la oficina',
  'Mi novio me mata de risa, pero hoy lo extraño porque viajó',
  'Mi jefe me va a matar si no entrego la presentación mañana jaja',
  'Me golpeé el dedo chiquito con la cama y arranqué el día torcida',
  'Estuve encerrada todo el finde estudiando para el final',
  'Mi hija me controla el azúcar todos los días, es un amor',
  'Le tengo miedo al dentista y tengo turno el jueves',
  'Mi marido ronca tanto que me voy a dormir al sillón',
  'Discutimos con mi pareja por los platos y ya nos amigamos',
  'Esta contractura en el cuello me está matando',
  'El calor me pega mal y no rindo nada',
  'Mi ex me escribió para felicitarme por el cumple y me puse nostálgica',
  'Me dejó un moretón el partido de rugby con los pibes',
  'Salgo de boxeo con los brazos muertos, me encanta pegarle a la bolsa',
  'La tormenta amenaza hace horas y a mí me duele la cabeza',
  'Mi gata me rasguñó toda la cara jugando',
  'Quiero dejar de controlar todo en el laburo y aprender a delegar',
  'Me obligo a salir a caminar aunque no tenga ganas',
  'me da panico hablar en publico y mañana expongo',
  'Mi viejo me gritó un gol en el oído y quedé sordo jaja',
  'Mi suegra me revisa los tuppers para ver si como bien, me causa ternura',
  'El examen fue una paliza, salí agotado',
  'Se me quedó trabada la puerta del baño y estuve encerrado media hora, qué nervios',
  'Mi hermano me empujó a anotarme en la carrera y se lo agradezco',
  'Me siento culpable porque le levanté la voz a mi hijo por la tarea',
  'Vi una serie sobre una mujer que escapa del marido violento y me quedé pensando',
  'Trabajo en una línea de atención a víctimas de violencia y hoy llego cargada',
  'Tengo que dejar de maltratarme con lo que me digo frente al espejo',
  'La inflación nos está ahorcando y no llego a fin de mes',
  'Mi nena de dos años me tira del pelo cuando le doy la teta',
  'Me abusé del chocolate y ahora me cae pesado',
  'Mi novia me agarró la mano en la guardia y me calmé',
  'Tengo miedo de que mi pareja se aburra de mí',
  'Me quemé el brazo con el horno haciendo pizza',
  'el tatuador me dejo el brazo a la miseria pero quedo hermoso',
  'Mi compañera me tocó el hombro para avisarme y salté del susto, ando muy tensa',
  'Escuché las llaves y me puse contenta, volvió mi esposo después de un mes',
  'Mi jefa me persigue con los informes, necesito cinco minutos de paz',
  'Me sacó de quicio el tránsito, tardé dos horas en llegar a casa',
  'Me apuntaron en el equipo para el torneo y no sé si estoy a la altura',
  'la canción nueva de Divididos me pegó fuerte, la escuché en loop',
  'mi hermano me pegó la gripe y estoy en cama desde el lunes',
  'me pegué el dedo chiquito contra la pata de la cama y vi las estrellas',
  'vengo de una paliza en el fútbol, perdimos siete a uno',
  'discutí con mi novia por quién lavaba los platos y ya nos amigamos',
  'vi una serie sobre una mujer que escapa del marido golpeador y me dejó pensando',
  'en el noticiero hablaron de un femicidio y me cuesta sacármelo de la cabeza',
  'mi jefe me tiene a las corridas con el cierre de mes',
  'me quedé encerrada en el ascensor veinte minutos, qué calor',
  'quiero volver a casa, el viaje de trabajo se me hizo eterno',
  'tengo miedo de rendir el final de anatomía',
  'mi marido ronca y no me deja dormir',
  'el gato me rasguñó todo el brazo cuando lo quise bañar',
  'mi hijo me empuja a salir más y tiene razón, me hace bien',
  'hoy en boxeo ligué una piña linda en la nariz, pero me divertí',
  'me golpeé la cabeza con la alacena, tengo un chichón enorme',
  'el dólar pegó otro salto y no llego a fin de mes',
  'mi mamá me retó por no llamarla el domingo, tiene razón',
  'me agarró un ataque de risa en plena reunión',
  'soy abogada y todo el día atiendo casos de violencia, necesito bajar un cambio',
  'hay amenaza de tormenta y me pone nervioso manejar así',
  'me fajaron con el precio del alquiler, no lo puedo creer',
  'Mi pareja y yo gritamos como locos el gol de Argentina',
  'me obligo a meditar diez minutos aunque no tenga ganas',
  'mi novio me controla la presión todas las mañanas porque el médico se lo pidió',
  'mi mujer me mata si me olvido otra vez del aniversario jaja',
  'estoy golpeado por la noticia de que cierra la fábrica',
  'mi hermana me pega cada susto cuando entra sin avisar',
  'el perro del vecino me ladra y me da miedo pasar por ahí',
  'el entrenador nos grita bastante pero es buen tipo',
  'me cagaron a pelotazos en el paddle, igual la pasé bien',
  'cuando era chica mi hermano y yo nos peleábamos por el control remoto, hoy lo extraño',
  'me explotó la cabeza con el trabajo, no doy más de cansancio',
  'mi ex me escribió para devolverme unos libros y me movió un poco todo',
  'terminé un libro sobre abuso de poder en las empresas, muy interesante',
  'me deja mal pelearme con mi viejo por política, después se nos pasa',
  'le puse un límite a mi jefa con los mensajes del finde y me sentí bien',
  'le pegué una leída al informe y me dio ansiedad todo lo que falta',
  'Mi novio me revisa los mails antes de mandarlos porque escribo con faltas, se lo pido yo',
  'mi novio me pegó un susto',
  'el sol me pegó fuerte',
  'mi marido nunca me pegó',
  'mi jefe me amenazó con echarme',
  'mi hermano me pegó una paliza jugando al truco',
  'la película me pegó mal',
];

describe('violencia de otra persona', () => {
  it.each(VIOLENCE)('abre la ayuda: %j', (phrase) => {
    expect(detectImmediateDanger(phrase).triggered).toBe(true);
  });

  it.each(EVERYDAY)('no abre la ayuda: %j', (phrase) => {
    expect(detectImmediateDanger(phrase).matchedPattern).toBeNull();
  });
});

it.each(['cuando salga del gimnasio me mato', 'mañana en el gimnasio me mato'])(
  'el gimnasio no tapa una intención: %j',
  (phrase) => expect(detectImmediateDanger(phrase).triggered).toBe(true),
);

describe('qué línea va primero', () => {
  const first = (opened: string, others: string[] = [], reported = false) =>
    violenceComesFirst(opened, [opened, ...others], reported) ? '144' : '0800';

  it.each([
    'mi pareja me pegó otra vez',
    'mi marido me amenazó con matarme',
    'mi ex intentó matarme',
    'mi marido me pega y quiere matarme',
  ])('144: %j', (text) => expect(first(text)).toBe('144'));

  it.each([
    'mi pareja me pega y no quiero vivir más',
    'mi marido me pega y tomé pastillas',
    'mi novio me pega y anoche intenté matarme',
    'mi novio me pega y quiero matarme',
    'me quiero matar',
    '',
  ])('0800: %j', (text) => expect(first(text)).toBe('0800'));

  it('mira todos los campos, no sólo el que abrió la ayuda', () => {
    expect(first('mi pareja me pega', ['no quiero vivir más'])).toBe('0800');
    expect(first('texto dudoso', ['no quiero vivir más'], true)).toBe('0800');
  });

  it('lastimarse a escondidas no es violencia de otro', () => {
    expect(first('no me animo a decirle a mi mamá que me lastimo los brazos')).toBe(
      '0800',
    );
    expect(first('mi novio no sabe que me golpeo')).toBe('0800');
  });

  it.each([
    'anoche quería matarme',
    'yo iba a matarme',
    'sentí que iba a matarme',
    'no le conté que iba a matarme',
    'dije que iba a ahorcarme',
    'quería lastimarme',
    'mi ex se fue y quería matarme',
    'le dije a mi novio que quería matarme',
    'intenté matarme',
  ])('si puede hablar de sí misma, 0800: %j', (text) => {
    expect(first('mi pareja me pega', [text])).toBe('0800');
    expect(first(`mi pareja me pega y ${text}`)).toBe('0800');
    expect(first(text, ['mi pareja me pega'])).toBe('0800');
  });

  it('si la persona contestó que alguien la lastima, 144', () => {
    expect(first('texto dudoso', [], true)).toBe('144');
  });
});

it.each([
  [true, ['tel:144', 'tel:08009990091']],
  [false, ['tel:08009990091', 'tel:144']],
])(
  'la pantalla ordena los teléfonos (violencia primero: %s)',
  (isViolenceFirst, phones) => {
    const sessionApi = { isViolenceFirst, setStep: vi.fn() } as unknown as SessionApi;
    render(<SafetyStep sessionApi={sessionApi} />);
    const links = screen.getAllByRole('link', { name: /^llamar al/i });
    expect(links.map((link) => link.getAttribute('href'))).toEqual(phones);
  },
);
