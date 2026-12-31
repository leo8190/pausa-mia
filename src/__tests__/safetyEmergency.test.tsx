import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SafetyStep } from '../components/SafetyStep';
import type { SessionApi } from '../hooks/useSession';
import { emergencyComesFirst } from '../lib/safetyDetector';

describe('emergencias primero si ya tomó algo', () => {
  it.each([
    'ingerí raticida hace una hora',
    'tomé 40 pastillas de ibuprofeno',
    'me tomé todas las pastillas',
    'acabo de tomar todas las pastillas que encontré',
    'me tomé las pastillas, todas',
    'tomé lavandina',
    'me tomé el veneno para ratas',
    'tengo una sobredosis',
    'me empastillé para no despertarme',
    'me intoxiqué con pastillas',
    'después de tomarme 40 pastillas me arrepentí',
    'me puse el triple de insulina',
    'quiero morirme, me tragué un blister entero',
    'no quiero vivir más y ya tomé un montón de pastillas',
    'quería tomarme una sola y me tomé un frasco entero de clona',
    'me tragué un blister',
    'me envenené con el raticida',
    'agarré el raticida del galpón y lo tomé',
    'quiero morirme, ya me tomé las pastillas',
    'me tomé la caja entera',
    'me tome medio litro de lavandina',
    'me tomé dos vasos de lavandina',
    'tragué mucha lavandina',
    'me tomé un poquito de cloro',
    'tomé un montón de lavandina',
    'me tomé la lavandina',
    'tomé el veneno',
    'terminé de tomarme 40 pastillas',
    'alcancé a tomarme 30 pastillas',
    'llegué a tragarme un blister entero',
    'volví a tomarme un frasco de pastillas',
    'tengo miedo hice una sobredosis',
    'mi viejo murió y yo hice una sobredosis',
    'me tomé todo el frasco',
    'me tomé todas las pastillas que me quedaban',
    'junté pastillas y me las tomé todas',
    'tomé pastillas para matarme',
    'acabo de inyectarme toda la insulina',
    'me arrepiento de tomarme 40 pastillas',
  ])('sí: %s', (text) => {
    expect(emergencyComesFirst([text])).toBe(true);
    expect(emergencyComesFirst(['quiero morirme', text])).toBe(true);
  });

  it.each([
    'quiero morirme',
    'quiero tomarme todas las pastillas',
    'voy a tomar 40 pastillas',
    'me quiero tomar un frasco de pastillas',
    'estoy por tomarme todas las pastillas',
    'tengo las pastillas en la mano',
    'quiero morirme, no tomé pastillas',
    'quiero morirme, tomé un ibuprofeno',
    'mi marido me pega',
    'me corté los brazos',
    'sobredosis de trabajo, no quiero vivir más',
    'me intoxiqué con mayonesa y me quiero matar',
    'quiero morirme, ya tomé todas las pastillas de hoy',
    'me gustaría tomarme todas las pastillas',
    'ya tomé todo tipo de antidepresivos y me quiero morir',
    'quiero morirme, me tomé las pastillas de la presión',
    'tengo miedo de una sobredosis',
    'tengo miedo de tomarme todas las pastillas',
    'mi hermano murió de una sobredosis y me quiero morir',
    'pensé en mezclar pastillas con alcohol',
    'mi marido me pega, tomé el detergente y me puse a lavar los platos',
    'quiero morirme, me tomé una caja de jugo',
    'quiero morirme, me tomé todos los remedios que me dio el médico',
  ])('no: %s', (text) => {
    expect(emergencyComesFirst([text])).toBe(false);
  });

  const phones = (api: Partial<SessionApi>) => {
    render(<SafetyStep sessionApi={{ setStep: vi.fn(), ...api } as SessionApi} />);
    return screen
      .getAllByRole('link', { name: /^llamar al/i })
      .map((link) => link.getAttribute('href'));
  };

  it('ordena los teléfonos, también si además hay violencia', () => {
    expect(phones({ isEmergencyFirst: true, isViolenceFirst: true })).toEqual([
      'tel:911',
      'tel:08003330160',
      'tel:08009990091',
      'tel:144',
    ]);
    expect(screen.getByRole('link', { name: '107' })).toHaveAttribute(
      'href',
      'tel:107',
    );
  });

  it('si no tomó nada, la pantalla queda como estaba', () => {
    expect(phones({ isEmergencyFirst: false, isViolenceFirst: false })).toEqual([
      'tel:08009990091',
      'tel:144',
    ]);
    expect(screen.queryByText(/ya tomaste algo/i)).toBeNull();
  });
});
