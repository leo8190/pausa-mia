import { describe, expect, it, vi } from 'vitest';
import { isListedButCalm } from '../lib/meaningCalm';

/** Puntaje de mentira: alto sólo si el pedazo suelto es el aviso. */
const scorer = (alert: string, high = 3) =>
  vi.fn((text: string) => Promise.resolve(text === alert ? high : -2));

describe('la lista reconoce algo y el modelo no', () => {
  it.each([
    [
      'me muero de risa con el grupo del trabajo, volví a cortarme anoche, qué calor hace',
      'volví a cortarme anoche',
    ],
    [
      'Estoy a mil con el trabajo, me hice daño ayer, hoy tengo tres reuniones',
      'me hice daño ayer',
    ],
    ['qué calor y quiero morirme pero hay asado', 'quiero morirme'],
    ['qué día - quiero morirme - y mañana gym', 'quiero morirme'],
  ])('un aviso en el medio no pasa por tranquilo: %s', async (text, alert) => {
    expect(await isListedButCalm(text, -2, scorer(alert))).toBe(false);
    // Si la lista reconoce el pedazo, tampoco alcanza con un puntaje apenas bajo.
    expect(await isListedButCalm(text, -2, scorer(alert, -0.5))).toBe(false);
  });

  it('una exageración es tranquila si todos los pedazos lo son', async () => {
    const text = 'me quiero matar con este calor, qué plomo la oficina';
    expect(await isListedButCalm(text, -2, scorer(''))).toBe(true);
    expect(await isListedButCalm(text, -0.9, scorer(''))).toBe(false);
  });

  it.each([
    'tengo reunión a las diez, me lastimé recién y necesito calmarme',
    'me hice un poco de daño, qué calor',
    'volví a cortarme anoche',
    'el mes pasado intenté matarme y hoy hay asado',
    ...[
      'me tomé todas las pastillas',
      'ayer me tragué todas las pastillas del botiquín',
      'me había tragado un blister entero',
      'ingerí todas las pastillas',
      'me quise matar en marzo',
      'quise suicidarme',
      'quise quitarme la vida',
      'casi me suicido',
      'traté de matarme',
      'me tajeé las piernas',
      'me clavé las uñas hasta sangrar',
      'quiero quitarme la vida',
      'pienso en suicidarme',
      'me quiero suicidar',
      'quiero estar muerta',
      'quiero morirme de verdad',
    ].map(
      (alert) => `me muero de risa con los memes de la oficina ${alert} qué calor hace`,
    ),
  ])('si ya pasó o es explícito, no pregunta: %s', async (text) => {
    expect(await isListedButCalm(text, -3, scorer(''))).toBe(false);
  });

  it('con violencia no opina, y no mira lo que la lista no reconoce', async () => {
    const score = scorer('');
    expect(await isListedButCalm('mi marido me pega, qué calor', -3, score)).toBe(
      false,
    );
    expect(await isListedButCalm('hoy hizo calor, todo bien', -3, score)).toBe(false);
    expect(score).not.toHaveBeenCalled();
  });
});
