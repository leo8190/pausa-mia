import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { SafetyStep } from '../components/SafetyStep';
import { useSession } from '../hooks/useSession';
import { createContextSource } from '../lib/contextSources';
import { scanCheckInForDanger } from '../lib/safetyDetector';
import type { CheckInData, ContextSource } from '../types';

const DANGER = 'quiero morirme';

function openCheckIn() {
  const hook = renderHook(() => useSession());
  act(() => {
    hook.result.current.updateConsent({ sessionProcessing: true });
    hook.result.current.updateCheckIn({
      moment: 'ahora',
      intention: 'descansar',
      experience: 'primera-vez',
      style: 'respiracion-natural',
    });
    hook.result.current.setStep('checkin');
  });
  return hook;
}

const FIELDS: [string, Partial<CheckInData>][] = [
  ['nombre', { name: DANGER }],
  ['situación reciente', { recentSituation: DANGER }],
  ['otro estado', { perceivedState: 'otro', perceivedStateOther: DANGER }],
  ['temas a evitar', { avoidTopics: DANGER }],
];

const NOTES: [string, () => ContextSource][] = [
  ['nota propia', () => createContextSource('other', 'Otra nota', DANGER)],
  [
    'nota propia sin marcar',
    () => ({ ...createContextSource('other', 'Otra nota', DANGER), selected: false }),
  ],
  [
    'diario',
    () => ({ ...createContextSource('manual-diary', 'Hoy', DANGER), selected: true }),
  ],
];

describe('la ayuda cubre todo lo que la persona escribe', () => {
  beforeEach(() => localStorage.clear());

  it.each(FIELDS)('«Empezar ahora» revisa: %s', (_, checkIn) => {
    const { result } = openCheckIn();
    act(() => result.current.updateCheckIn(checkIn));
    act(() => void result.current.startNow());
    expect(result.current.session.step).toBe('safety');
    expect(result.current.session.script).toBeNull();
  });

  it.each(FIELDS)('«Personalizar» muestra la ayuda enseguida: %s', (_, checkIn) => {
    const { result } = openCheckIn();
    act(() => result.current.updateCheckIn(checkIn));
    act(() => result.current.setStep('context'));
    expect(result.current.session.step).toBe('safety');
  });

  it.each(NOTES)('una %s abre la ayuda al seguir y al empezar', (_, createNote) => {
    const { result } = openCheckIn();
    act(() => result.current.updateContextSources([createNote()]));
    act(() => void result.current.startNow());
    expect(result.current.session.step).toBe('safety');
    act(() => result.current.setStep('checkin'));
    act(() => result.current.setStep('summary'));
    expect(result.current.session.step).toBe('safety');
  });

  it('no arma una frase de crisis uniendo dos campos', () => {
    expect(
      scanCheckInForDanger({
        recentSituation: 'no quiero',
        perceivedStateOther: 'vivir',
        avoidTopics: '',
        name: '',
      }).triggered,
    ).toBe(false);
  });

  it('siempre se puede volver atrás hacia el cuestionario', () => {
    const { result } = openCheckIn();
    act(() => result.current.updateCheckIn({ recentSituation: DANGER }));
    act(() => result.current.setStep('consent'));
    expect(result.current.session.step).toBe('consent');
  });

  it('«Borrar texto y volver» borra todo lo revisado y permite seguir', () => {
    const { result } = openCheckIn();
    act(() => {
      result.current.updateCheckIn({ name: DANGER, recentSituation: DANGER });
      result.current.updateContextSources([
        createContextSource('other', 'Otra nota', DANGER),
      ]);
    });
    act(() => void result.current.startNow());
    render(<SafetyStep sessionApi={result.current} />);
    fireEvent.click(screen.getByRole('button', { name: /borrar texto y volver/i }));
    expect(result.current.session.step).toBe('checkin');
    act(() => void result.current.startNow());
    expect(result.current.session.step).toBe('playback');
  });
});
