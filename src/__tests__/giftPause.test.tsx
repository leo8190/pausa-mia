import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import App from '../App';
import { GiftPause } from '../components/GiftPause';
import { useSession, type SessionApi } from '../hooks/useSession';
import { getCounterSource } from '../lib/anonymousCounter';
import { COLLECTIONS, RAPIDA_1_MIN } from '../lib/collections';
import { giftFor, giftFromSearch, giftUrl } from '../lib/giftPause';
import {
  GUEST_PROGRESS_KEY,
  clearGuestProgress,
  saveGuestProgress,
  type GuestProgressInput,
} from '../lib/guestProgressStorage';
import { createInitialSession } from '../lib/session';

const PRESETS = [RAPIDA_1_MIN, ...COLLECTIONS];
const SLEEP = COLLECTIONS.find((preset) => preset.id === 'sueno')!;

const PROGRESS: GuestProgressInput = {
  duration: 5,
  voiceVariant: 'es-neutro',
  intention: 'concentrarse',
  style: 'atencion-abierta',
  moment: 'ahora',
  experience: 'basica',
  step: 'checkin',
  meditationCompleted: false,
  meditationCount: 0,
};

function api(overrides: object = {}) {
  const session = createInitialSession();
  return {
    session: { ...session, checkIn: { ...session.checkIn, ...SLEEP } },
    canOfferGift: true,
    ...overrides,
  } as unknown as SessionApi;
}

beforeEach(() => {
  clearGuestProgress();
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ aiEnabled: false }) }),
  );
});
afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

describe('enlace de regalo', () => {
  it('cada pausa de la portada va y vuelve, y se cuenta como compartida', () => {
    for (const preset of PRESETS) {
      const { search } = new URL(giftUrl(preset));
      expect(giftFromSearch(search)).toBe(preset);
      expect(getCounterSource(search)).toBe('shared');
    }
    expect(new Set(PRESETS.map(giftUrl)).size).toBe(PRESETS.length);
  });

  it('ignora nombres desconocidos o maliciosos', () => {
    for (const value of ['', 'xx', '__proto__', '<script>', 'sueno'])
      expect(giftFromSearch(`?pausa=${encodeURIComponent(value)}`)).toBeNull();
    expect(giftFromSearch('')).toBeNull();
  });

  it('una pausa a medida no revela sus opciones: regala la primera', () => {
    const custom = { ...SLEEP, duration: 3 as const };
    expect(giftFor(custom).id).toBe('principiantes');
    expect(giftFor({ ...SLEEP })).toBe(SLEEP);
  });
});

describe('regalar al terminar', () => {
  beforeEach(() => saveGuestProgress(PROGRESS));

  it('abre el menú del teléfono sin nada personal', () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share });
    const sessionApi = api();
    sessionApi.session.checkIn.name = 'Ana';
    sessionApi.session.checkIn.recentSituation = 'algo muy mío';
    render(<GiftPause sessionApi={sessionApi} />);
    fireEvent.click(screen.getByRole('button', { name: 'Regalar una pausa' }));
    expect(share).toHaveBeenCalledWith({
      text: expect.stringContaining('«Antes de dormir»'),
      url: giftUrl(SLEEP),
    });
    expect(JSON.stringify(share.mock.calls)).not.toMatch(/Ana|algo muy mío/);
  });

  it('sin menú copia, y si no puede copiar muestra el enlace', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(<GiftPause sessionApi={api()} />);
    const button = screen.getByRole('button', { name: 'Regalar una pausa' });
    fireEvent.click(button);
    expect(await screen.findByText(/mensaje copiado/i)).toBeInTheDocument();
    expect(writeText.mock.calls[0][0]).toContain(giftUrl(SLEEP));

    writeText.mockRejectedValue(new Error('no'));
    fireEvent.click(button);
    expect(await screen.findByLabelText('Enlace para regalar')).toHaveValue(
      giftUrl(SLEEP),
    );
  });

  it('cerrar el menú sin elegir no copia ni avisa nada', async () => {
    const abort = Object.assign(new Error('x'), { name: 'AbortError' });
    const writeText = vi.fn();
    vi.stubGlobal('navigator', {
      share: vi.fn().mockRejectedValue(abort),
      clipboard: { writeText },
    });
    render(<GiftPause sessionApi={api()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Regalar una pausa' }));
    await Promise.resolve();
    await Promise.resolve();
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('sin memoria en el dispositivo no aparece', () => {
    clearGuestProgress();
    const { container } = render(<GiftPause sessionApi={api()} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('después de la pantalla de ayuda, con la venta apagada', () => {
  const offered = () => screen.queryByRole('button', { name: 'Regalar una pausa' });
  /** Escucha una pausa de la portada y llega al cierre. */
  function finishPause() {
    const hook = renderHook(() => useSession());
    act(() => void hook.result.current.startQuick(SLEEP));
    act(() => hook.result.current.setStep('feedback'));
    const view = render(<GiftPause sessionApi={hook.result.current} />);
    const visible = offered() !== null;
    view.unmount();
    hook.unmount();
    return visible;
  }
  function openHelp() {
    const hook = renderHook(() => useSession());
    act(() => {
      hook.result.current.updateConsent({ sessionProcessing: true });
      hook.result.current.updateCheckIn({ recentSituation: 'quiero morirme' });
    });
    act(() => hook.result.current.setStep('summary'));
    expect(hook.result.current.session.step).toBe('safety');
    expect(hook.result.current.canOfferGift).toBe(false);
    hook.unmount();
  }

  it('una visita nueva sí lo ofrece', () => {
    expect(finishPause()).toBe(true);
  });

  it('no aparece al recargar una vez, dos veces ni al abrir un regalo', () => {
    openHelp();
    expect(finishPause()).toBe(false);
    expect(finishPause()).toBe(false);
    window.history.replaceState(null, '', '/?pausa=dormir&pm_source=shared');
    expect(finishPause()).toBe(false);
    expect(sessionStorage).toHaveLength(0);
    expect(localStorage.getItem(GUEST_PROGRESS_KEY)).not.toMatch(/safety/);
  });

  it('una recarga no lo ofrece aunque no haya progreso guardado', () => {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      { type: 'reload' } as unknown as PerformanceEntry,
    ]);
    expect(finishPause()).toBe(false);
    vi.restoreAllMocks();
  });

  it('al volver otro día se ofrece de nuevo', () => {
    saveGuestProgress({ ...PROGRESS, updatedAt: Date.now() - 24 * 60 * 60 * 1000 });
    expect(finishPause()).toBe(true);
  });
});

describe('recibir un regalo', () => {
  it('se ve aunque haya un formulario a medias, y se va al avanzar', () => {
    saveGuestProgress(PROGRESS);
    window.history.replaceState(null, '', '/?pausa=dormir&pm_source=shared');
    render(<App />);
    expect(
      screen.getByRole('heading', { name: 'Te regalaron una pausa' }),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Escuchar mi regalo · 10 min' }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /a mi medida/i }));
    expect(window.location.search).toBe('?pm_source=shared');
  });
});

it('el ícono es UTF-8 válido: con otra codificación el navegador no lo dibuja', () => {
  const bytes = readFileSync('public/icon.svg');
  expect(new TextDecoder('utf-8', { fatal: true }).decode(bytes)).toContain('Mía');
});
