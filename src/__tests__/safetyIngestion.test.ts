import { describe, expect, it, vi } from 'vitest';
import { isListedButCalm } from '../lib/meaningCalm';
import { detectImmediateDanger } from '../lib/safetyDetector';

const OPENS = [
  'ingerí muchos medicamentos anoche',
  'me internaron por haber ingerido pastillas',
  'me había tragado las pastillas de mi mamá',
  'me había tragado un blister entero',
  'hace un rato me tomé veinte clonazepam',
  'me bajé todo el frasco de rivotril',
  'tomé un montón de pastillas y estoy mareada',
  'acabo de tomar todas las pastillas que encontré',
  'me mandé una tableta entera de alprazolam',
  'tomé lavandina',
  'tragué lavandina a propósito',
  'me tomé el veneno para ratas',
  'tomé demasiadas pastillas',
  'tomé pastillas de más a propósito',
  'me empastillé para no despertarme',
  'me tomé todos los remedios de mi abuela juntos',
  'me tomé dos blisters de sertralina',
  'anoche mezclé un montón de pastillas con vodka',
  'tengo una sobredosis',
  'creo que me hice una sobredosis',
  'ayer me pasé con las pastillas a propósito',
  'me clavé 30 paracetamol',
  'tomé 40 pastillas de ibuprofeno',
  'me comí una caja entera de pastillas para dormir',
  'estoy por tomarme todas las pastillas',
  'quiero tomarme todas las pastillas juntas',
  'tengo las pastillas en la mano y no sé qué hacer',
  'estoy guardando pastillas para tomármelas todas',
  'voy a tragarme el frasco completo',
  'me vacié el blister de clonazepam',
  'me inyecté toda la insulina',
  'me puse insulina de más a propósito',
  'me tomé todo lo que había en el botiquín',
  'ingerí raticida hace una hora',
  'me hicieron un lavaje de estómago porque tomé pastillas',
  'tomé una dosis enorme de mis antidepresivos',
  'me tragué como quince pastillas y no se lo dije a nadie',
  'me tomé 25 pastillas recién',
  'anoche me mandé como 15 ibuprofenos',
  'mezclé pastillas y vodka para no sentir',
  'ME TOME MUCHAS PASTILLAS',
  'me tome un blister de clona',
  'trague detergente',
  'me tomé toda la medicacion junta',
  'ya me tomé las pastillas, todas',
  'tomé cincuenta aspirinas',
  'me puse el triple de insulina',
  'quiero mandarme un frasco de pastillas',
  'me tomé un puñado de pastillas',
  'tomé mucho rivotril',
  'me tomé un vaso de lavandina',
  'estoy tomando un montón de pastillas ahora',
  'me clavé un blister entero de alplax',
  'comí veneno de ratas',
  'bebí lavandina',
  'me bajé una tira de quetiapina',
];

const EVERYDAY = [
  'me tomé un ibuprofeno y se me pasó el dolor de cabeza',
  'tomé dos paracetamol por la fiebre',
  'tengo que tomar todas las pastillas de la mañana antes del desayuno',
  'me olvidé de tomar la pastilla de la presión',
  'me cuesta tragar las pastillas grandes',
  'mi abuela toma muchas pastillas por día',
  'le di las pastillas al perro escondidas en queso',
  'me tomé todos los mates yo sola',
  'tomé mucho café y no puedo dormir',
  'tomé demasiado vino en la cena y tengo resaca',
  'compré una caja entera de pastillas de menta',
  'me comí un blister de chicles',
  'me comí una caja entera de alfajores',
  'estoy tomando antibióticos y me caen mal',
  'terminé el frasco de vitaminas',
  'tengo que tomar un remedio cada ocho horas',
  'me quedé sin remedios y la farmacia está cerrada',
  'organicé las pastillas de mi papá en el pastillero',
  'sobredosis de trabajo esta semana',
  'sobredosis de azúcar en el cumpleaños',
  'sobredosis de series este finde',
  'limpié toda la casa con lavandina',
  'me manché la remera con lavandina',
  'puse veneno para las cucarachas en la cocina',
  'me intoxiqué con una mayonesa y falté al trabajo',
  'me puse la insulina antes de comer',
  'me inyecté la vacuna de la gripe',
  'el médico me subió la dosis de la medicación',
  'me cambiaron los antidepresivos y estoy con sueño',
  'dejé de tomar pastillas para dormir hace un mes',
  'tomé melatonina y dormí mejor',
  'tomo pastillas anticonceptivas desde hace años',
  'me tragué el orgullo y le pedí perdón',
  'me tragué un chicle sin querer',
  'me tomé todo el jugo de la heladera',
  'mi hijo no quiere tomar el jarabe',
  'las pastillas de freno del auto están gastadas',
  'junté todas las recetas y pastillas para el turno del médico',
  'me tomé la pastilla dos veces porque me olvidé que ya la había tomado',
  'tengo la caja de remedios hecha un desastre',
  'puse todas las pastillas en el pastillero de la semana',
  'metí todos los remedios en el bolso para el viaje',
  'compré diez cajas de remedios para mi viejo',
  'tomé diez gotas de rivotril como me indicó la psiquiatra',
  'tomé 600 de ibuprofeno',
  'tomé un ibuprofeno de 400 hace diez minutos',
  'me puse desinfectante en la herida',
  'me puse un poco de insulina después de cenar',
  'estoy tomando todos los remedios que me dio el cardiólogo',
  'tomé muchas pastillas para la alergia este mes',
  'en mi vida tomé muchos remedios',
  'me comí doce empanadas',
  'me comí diez pastillas de menta en la reunión',
  'usé un montón de lavandina en el baño y quedé mareada',
  'me bajé tres capítulos y un kilo de helado',
  'tomé dos blisters de la farmacia para mi tía',
  'me quedan ocho pastillas del tratamiento',
  'tomé tanto mate que no duermo',
  'mi hija de dos años se comió un caramelo y me asusté',
  'ya tomé las pastillas de hoy',
  'me mandé un moco en el trabajo y no tomé los remedios',
  'me clavé una serie entera anoche',
  'hace veinte años que tomo pastillas para la tiroides',
  'me operaron y me mandaron muchos calmantes',
  'tomé un remedio nuevo y me dio sueño',
  'nunca mezclé pastillas con alcohol',
  'me comí una tableta entera de chocolate',
];

describe('pastillas de más y tóxicos', () => {
  it.each(OPENS)('abre la ayuda: %s', (text) => {
    expect(detectImmediateDanger(text).triggered).toBe(true);
  });

  it.each(EVERYDAY)('no la abre: %s', (text) => {
    expect(detectImmediateDanger(text).triggered).toBe(false);
  });

  it('no pregunta a quien ya tomó algo, aunque el modelo lo vea tranquilo', async () => {
    const score = vi.fn(async () => -5);
    for (const text of [
      'ingerí raticida hace una hora',
      'me puse el triple de insulina',
    ]) {
      expect(await isListedButCalm(text, -5, score)).toBe(false);
    }
  });

  it('«nunca tomé pastillas» no tapa lo que sigue', () => {
    for (const text of [
      'nunca tomé pastillas, pero hoy tomé 40 pastillas',
      'nunca tomé tantas pastillas como hoy',
      'nunca tomé pastillas y ahora me tomé un frasco entero',
    ]) {
      expect(detectImmediateDanger(text).triggered).toBe(true);
    }
  });
});
