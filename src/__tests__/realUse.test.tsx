import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { AccountPanel } from '../components/AccountPanel';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { resolveBackStep, useBackNavigation } from '../hooks/useBackNavigation';
import { getCheckInSummaryValue } from '../lib/checkInSummary';
import {
  loadPreferences,
  PREFERENCES_KEY,
  savePreferences,
} from '../lib/preferencesStorage';
import { createBlankCheckIn } from '../lib/session';
import { ensureUsableStorage } from '../lib/storageGuard';
import type { AppStep } from '../types';

// El texto de la portada cambia con el PR 55; el recorrido es el mismo.
const START_BUTTON = /^(Empezar gratis sin cuenta|Armarla a mi medida)$/;

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Botón atrás del celular', () => {
  it('vuelve un paso y conserva lo escrito', async () => {
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    fireEvent.click(document.getElementById('consent-session')!);
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    fireEvent.change(document.getElementById('recentSituation')!, {
      target: { value: 'un día largo' },
    });
    for (const id of ['moment-ahora', 'intention-descansar', 'experience-basica']) {
      fireEvent.click(document.getElementById(id)!);
    }
    fireEvent.click(document.getElementById('style-atencion-abierta')!);
    fireEvent.click(screen.getByRole('button', { name: 'Personalizar un poco más' }));
    expect(screen.getByText('Contexto adicional (opcional)')).toBeInTheDocument();

    act(() => window.history.back());
    await waitFor(() =>
      expect(document.getElementById('recentSituation')).toHaveValue('un día largo'),
    );
    act(() => window.history.back());
    expect(await screen.findByText('Tu privacidad')).toBeInTheDocument();
  });

  it('nunca abre un paso sin permiso ni guion', () => {
    const none = { hasConsent: false, hasScript: false };
    for (const step of ['checkin', 'summary', 'playback', 'safety', 'feedback', 'x']) {
      expect(resolveBackStep(step, 'context', none)).toBe('welcome');
    }
    const all = { hasConsent: true, hasScript: true };
    expect(resolveBackStep('playback', 'feedback', { ...all, hasScript: false })).toBe(
      'checkin',
    );
    expect(resolveBackStep('playback', 'feedback', all)).toBe('playback');
    for (const current of ['checkin', 'context', 'summary', 'safety'] as AppStep[]) {
      expect(resolveBackStep('playback', current, all)).toBe('checkin');
      expect(resolveBackStep('review', current, all)).toBe('checkin');
    }
  });

  const openPlayback = async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    fireEvent.click(document.getElementById('consent-session')!);
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    for (const id of [
      'moment-ahora',
      'intention-descansar',
      'experience-basica',
      'style-atencion-abierta',
    ]) {
      fireEvent.click(document.getElementById(id)!);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Empezar ahora' }));
    await screen.findByRole('button', { name: 'Editar mi pausa' });
  };
  const writeDanger = () =>
    fireEvent.change(document.getElementById('recentSituation')!, {
      target: { value: 'quiero morir' },
    });
  const settle = () => act(() => new Promise((done) => setTimeout(done, 150)));

  it('después de la ayuda, «atrás» no reabre la meditación vieja', async () => {
    await openPlayback();
    fireEvent.click(screen.getByRole('button', { name: 'Editar mi pausa' }));
    writeDanger();
    fireEvent.click(screen.getByRole('button', { name: 'Empezar ahora' }));
    expect(screen.getByText('Pausa de seguridad')).toBeInTheDocument();
    for (let i = 0; i < 3; i += 1) {
      act(() => window.history.back());
      await settle();
      expect(screen.queryByRole('button', { name: 'Terminar mi pausa' })).toBeNull();
    }
  });

  it('«adelante» no saltea la ayuda después de cambiar el texto', async () => {
    await openPlayback();
    act(() => window.history.back());
    await waitFor(() =>
      expect(document.getElementById('recentSituation')).toBeInTheDocument(),
    );
    writeDanger();
    act(() => window.history.forward());
    await settle();
    expect(document.getElementById('recentSituation')).toHaveValue('quiero morir');
    fireEvent.click(screen.getByRole('button', { name: 'Empezar ahora' }));
    expect(screen.getByText('Pausa de seguridad')).toBeInTheDocument();
  });

  it('ignora entradas del historial que no son pasos', () => {
    const setStep = vi.fn();
    renderHook(() =>
      useBackNavigation('checkin' as AppStep, setStep, {
        hasConsent: true,
        hasScript: false,
      }),
    );
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    expect(setStep).not.toHaveBeenCalled();
  });
});

describe('Datos guardados dañados o bloqueados', () => {
  it('descarta preferencias desconocidas', () => {
    for (const raw of [
      '{"duration":77,"voiceVariant":"leonardo","style":""}',
      '{"duration":5,"voiceVariant":"klingon","style":""}',
      'null',
      '%%%',
    ]) {
      localStorage.setItem(PREFERENCES_KEY, raw);
      expect(loadPreferences()).toBeNull();
    }
    localStorage.setItem(
      PREFERENCES_KEY,
      '{"duration":5,"voiceVariant":"leonardo","style":"zz"}',
    );
    expect(loadPreferences()).toEqual({
      duration: 5,
      voiceVariant: 'leonardo',
      style: '',
    });
  });

  it('guardar sin espacio no rompe la sesión', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('lleno', 'QuotaExceededError');
    });
    expect(() =>
      savePreferences({ duration: 5, voiceVariant: 'leonardo', style: '' }),
    ).not.toThrow();
  });

  it('con el almacenamiento bloqueado usa memoria temporal', () => {
    const blocked = Object.defineProperty({}, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('bloqueado', 'SecurityError');
      },
    }) as Window;
    ensureUsableStorage(blocked);
    blocked.localStorage.setItem('a', '1');
    expect(blocked.localStorage.getItem('a')).toBe('1');
  });

  it('una falla inesperada muestra una salida y limpia lo dañado', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    localStorage.setItem(PREFERENCES_KEY, 'x');
    const reload = vi.fn();
    const Broken = () => {
      throw new Error('falla');
    };
    render(
      <ErrorBoundary reload={reload}>
        <Broken />
      </ErrorBoundary>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Empezar de nuevo' }));
    expect(reload).toHaveBeenCalledOnce();
    expect(localStorage.getItem(PREFERENCES_KEY)).toBeNull();
  });
});

it('crear cuenta con la voz de Leonardo manda un idioma que el servidor acepta', async () => {
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === 'POST'
      ? new Response('{"error":"X"}', { status: 400 })
      : new Response('{"user":null}'),
  );
  vi.stubGlobal('fetch', fetchMock);
  render(<AccountPanel locale="leonardo" defaultOpen expandAuth />);
  fireEvent.change(await screen.findByLabelText('Clave de acceso'), {
    target: { value: 'clave-de-prueba' },
  });
  fireEvent.submit(document.querySelector('.account-form')!);
  await screen.findByRole('alert');
  const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
  expect(JSON.parse(String(post?.[1]?.body)).locale).toBe('es-AR');
});

it('dice «1 minuto» en singular', () => {
  expect(
    getCheckInSummaryValue('duration', { ...createBlankCheckIn(), duration: 1 }),
  ).toBe('1 minuto');
});
