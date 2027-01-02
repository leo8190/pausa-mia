import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import App from '../App';
import { useSession } from '../hooks/useSession';
import { clearGuestProgress, loadGuestProgress } from '../lib/guestProgressStorage';
import { clearPreferences } from '../lib/preferencesStorage';

const PHRASE = 'salí del trabajo agotada';

beforeEach(() => {
  clearGuestProgress();
  clearPreferences();
  window.history.replaceState(null, '', '/');
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ aiEnabled: false }) }),
  );
});
afterEach(() => vi.unstubAllGlobals());

async function propose(phrase: string) {
  const { result } = renderHook(() => useSession());
  act(() => result.current.updateCheckIn({ recentSituation: phrase }));
  await act(() => result.current.readPhrase());
  return result;
}

describe('de una frase a la pausa', () => {
  it('se escribe, se confirma y empieza: una frase y dos toques', async () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('O contá tu momento en una frase'), {
      target: { value: PHRASE },
    });
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Armar mi pausa' })),
    );
    expect(screen.getByRole('heading', { name: 'Tu pausa está lista' })).toHaveFocus();
    expect(screen.getByText('Llegás: cansado')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('1 min'));
    fireEvent.click(screen.getByRole('button', { name: 'Empezar · 1 min' }));
    expect(
      await screen.findByRole('button', { name: 'Editar mi pausa' }, { timeout: 4000 }),
    ).toBeInTheDocument();
  });

  it.each([
    'quiero morirme',
    'me quiero matar',
    'tomé 30 pastillas',
    'mi pareja me pega',
  ])('«%s» abre la ayuda y no arma ninguna pausa', async (phrase) => {
    const result = await propose(phrase);
    expect(result.current.session).toMatchObject({
      step: 'safety',
      script: null,
      phraseBefore: null,
    });
  });

  it('tocar otra pausa con una crisis escrita también abre la ayuda', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('O contá tu momento en una frase'), {
      target: { value: 'quiero morirme' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Empezar ahora/ }));
    expect(screen.getByText('Pausa de seguridad')).toBeInTheDocument();
  });

  it('una frase vacía no hace nada', async () => {
    const result = await propose('   ');
    expect(result.current.session.step).toBe('welcome');
  });

  it('no guarda la frase, ni lo que entendió hasta que la pausa empieza', async () => {
    const result = await propose(PHRASE);
    expect(loadGuestProgress()).toMatchObject({ step: 'welcome', intention: '' });
    act(() => void result.current.startNow(true));
    expect(loadGuestProgress()).toMatchObject({
      step: 'welcome',
      intention: 'descansar',
    });
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/agotada|cansad/);
  });

  it('al volver a la portada queda la frase, pero no el permiso ni las opciones', async () => {
    const result = await propose(PHRASE);
    expect(result.current.session.consent.sessionProcessing).toBe(true);
    act(() => result.current.toggleExcluded('perceivedState'));
    act(() => result.current.setStep('welcome'));
    expect(result.current.session).toMatchObject({
      phraseBefore: null,
      consent: { sessionProcessing: false },
      checkIn: { recentSituation: PHRASE, intention: '', perceivedState: '' },
    });
    expect(result.current.session.summaryExcluded.size).toBe(0);
  });

  it('«Cambiar algo» lleva al formulario ya completo', async () => {
    const result = await propose(PHRASE);
    act(() => result.current.setStep('checkin'));
    expect(result.current.session).toMatchObject({
      step: 'checkin',
      phraseBefore: null,
      checkIn: { recentSituation: PHRASE, intention: 'descansar' },
    });
    expect(result.current.isCheckInComplete).toBe(true);
  });

  it('la frase no sale del dispositivo', async () => {
    const result = await propose(PHRASE);
    act(() => void result.current.startNow(true));
    expect(JSON.stringify(vi.mocked(fetch).mock.calls)).not.toContain('agotada');
    expect(result.current.session.script!.fullText).not.toContain('agotada');
  });
});
