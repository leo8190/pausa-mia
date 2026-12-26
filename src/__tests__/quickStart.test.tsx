import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { LeonardoPlayback } from '../components/LeonardoPlayback';
import { useSession, type SessionApi } from '../hooks/useSession';
import { COLLECTIONS, RAPIDA_1_MIN, collectionCheckInFields } from '../lib/collections';
import {
  GUEST_PROGRESS_KEY,
  clearGuestProgress,
  loadGuestProgress,
  saveGuestProgress,
  type GuestProgressInput,
} from '../lib/guestProgressStorage';
import { clearPreferences, loadPreferences } from '../lib/preferencesStorage';
import { charsToGenerate } from '../lib/recordedPhrases';
import { createInitialSession } from '../lib/session';

const player = vi.hoisted(() => ({
  state: {
    status: 'idle',
    currentSegmentIndex: 0,
    completed: 0,
    error: null as string | null,
  },
  nativeReady: true,
  native: true,
  play: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  stop: vi.fn(),
  mountAudio: vi.fn(),
}));
vi.mock('../hooks/useLeonardoVoicePlayer', () => ({
  useLeonardoVoicePlayer: () => player,
}));

const FIRST = COLLECTIONS.find((preset) => preset.id === 'principiantes')!;
const SAVED: GuestProgressInput = {
  duration: 5,
  voiceVariant: 'leonardo',
  intention: 'descansar',
  style: 'recorrido-corporal',
  moment: 'ahora',
  experience: 'basica',
  step: 'checkin',
  meditationCompleted: false,
  meditationCount: 0,
};

beforeEach(() => {
  clearGuestProgress();
  clearPreferences();
  vi.stubEnv('VITE_LEONARDO_TTS_ENDPOINT', 'https://voice.example.test');
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ aiEnabled: false }) }),
  );
});
afterEach(() => {
  player.state.error = null;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('empezar en un toque', () => {
  it('ninguna pausa de la portada necesita generar voz ni gastar cupo', () => {
    const { result } = renderHook(() => useSession());
    for (const preset of [RAPIDA_1_MIN, ...COLLECTIONS]) {
      act(() => void result.current.startQuick(collectionCheckInFields(preset)));
      const { script, step } = result.current.session;
      expect(step).toBe('playback');
      expect(charsToGenerate(script!.segments.map((part) => part.text))).toBe(0);
    }
  });

  it('la pausa siguiente a una terminada no repite el guion, y volver a una sin terminar sí', () => {
    const { result } = renderHook(() => useSession());
    const start = () => {
      act(() => void result.current.startQuick(collectionCheckInFields(FIRST)));
      return result.current.session.script!.fullText;
    };
    const first = start();
    expect(start()).toBe(first);
    saveGuestProgress({ ...loadGuestProgress()!, meditationCount: 1 });
    const second = start();
    expect(second).not.toBe(first);
    expect(result.current.session.step).toBe('playback');
  });

  it('descarta el texto personal que hubiera quedado de antes', () => {
    const { result } = renderHook(() => useSession());
    act(() =>
      result.current.updateCheckIn({ name: 'Ana', recentSituation: 'algo muy mío' }),
    );
    act(() => void result.current.startQuick(collectionCheckInFields(FIRST)));
    const { checkIn, script, quickStart } = result.current.session;
    expect(quickStart).toBe(true);
    expect(checkIn).toMatchObject({ name: '', recentSituation: '', avoidTopics: '' });
    expect(script!.fullText).not.toMatch(/Ana|algo muy mío/);
  });

  it('si había un pedido de ayuda escrito, abre la ayuda en vez de descartarlo', () => {
    const { result } = renderHook(() => useSession());
    act(() => {
      result.current.updateConsent({ sessionProcessing: true });
      result.current.updateCheckIn({ recentSituation: 'quiero morirme' });
    });
    act(() => result.current.setStep('consent'));
    act(() => result.current.setStep('welcome'));
    act(() => void result.current.startQuick(collectionCheckInFields(FIRST)));
    expect(result.current.session).toMatchObject({ step: 'safety', script: null });
  });

  it('no deja aceptado el uso de respuestas: editar pasa por «Tu privacidad»', () => {
    const { result } = renderHook(() => useSession());
    act(() => void result.current.startQuick(collectionCheckInFields(FIRST)));
    expect(result.current.session.consent.sessionProcessing).toBe(false);
    for (const step of ['checkin', 'context', 'summary'] as const) {
      act(() => result.current.setStep(step));
      expect(result.current.session.step).toBe('consent');
    }
  });

  it('al personalizar una pausa de un toque vuelve a pedir permiso para la voz', async () => {
    const { result } = renderHook(() => useSession());
    act(() => void result.current.startQuick(collectionCheckInFields(FIRST)));
    act(() => result.current.setStep('checkin'));
    act(() => result.current.updateConsent({ sessionProcessing: true }));
    act(() => result.current.setStep('checkin'));
    act(() => result.current.updateCheckIn({ perceivedState: 'sensible' }));
    act(() => result.current.setStep('summary'));
    await act(async () => void result.current.tryGenerate());
    expect(result.current.session.step).toBe('review');
    act(() => result.current.setStep('playback'));
    expect(result.current.session.quickStart).toBe(false);
    render(<LeonardoPlayback sessionApi={result.current} />);
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Reproducir' })).toBeDisabled();
    expect(player.play).not.toHaveBeenCalled();
  });

  it('empieza a sonar una sola vez, sin otra casilla', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useSession());
    act(() => void result.current.startQuick(collectionCheckInFields(FIRST)));
    const view = render(<LeonardoPlayback sessionApi={result.current} />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    act(() => void vi.runAllTimers());
    view.rerender(<LeonardoPlayback sessionApi={result.current} />);
    act(() => void vi.runAllTimers());
    expect(player.play).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('con texto personal sigue pidiendo el permiso de siempre', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useSession());
    act(() => {
      result.current.updateConsent({ sessionProcessing: true });
      result.current.updateCheckIn({ ...collectionCheckInFields(FIRST), name: 'Ana' });
    });
    act(() => void result.current.startNow());
    expect(result.current.session.quickStart).toBe(false);
    render(<LeonardoPlayback sessionApi={result.current} />);
    act(() => void vi.runAllTimers());
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(player.play).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('una marca de un toque no alcanza si alguna frase hay que generarla', () => {
    const sessionApi = {
      session: {
        script: { segments: [{ text: 'Frase nueva.', pauseAfterMs: 1 }] },
        autoStartPlayback: true,
        quickStart: true,
      },
      clearAutoStartPlayback: vi.fn(),
    } as unknown as SessionApi;
    render(<LeonardoPlayback sessionApi={sessionApi} />);
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(player.play).not.toHaveBeenCalled();
  });

  it('si la voz falla ofrece otra', () => {
    player.state.error = 'No pudimos preparar la voz de Leonardo.';
    const { result } = renderHook(() => useSession());
    act(() => void result.current.startQuick(collectionCheckInFields(FIRST)));
    render(<LeonardoPlayback sessionApi={result.current} />);
    fireEvent.click(screen.getByRole('button', { name: /voz argentina/i }));
    expect(result.current.session.checkIn.voiceVariant).toBe('es-AR');
  });
});

describe('volver', () => {
  it('recuerda la voz de Leonardo, salvo que no haya servicio', () => {
    saveGuestProgress(SAVED);
    expect(createInitialSession().checkIn.voiceVariant).toBe('leonardo');
    vi.stubEnv('VITE_LEONARDO_TTS_ENDPOINT', '');
    expect(createInitialSession().checkIn.voiceVariant).toBe('es-neutro');
  });

  it('retoma lo que quedó a medias hace poco, no lo viejo ni el cierre', () => {
    saveGuestProgress(SAVED);
    expect(createInitialSession().step).toBe('checkin');
    saveGuestProgress({ ...SAVED, updatedAt: Date.now() - 3 * 60 * 60 * 1000 });
    expect(createInitialSession()).toMatchObject({
      step: 'welcome',
      consent: { sessionProcessing: false },
      checkIn: { intention: 'descansar' },
    });
    saveGuestProgress({ ...SAVED, step: 'feedback' });
    expect(createInitialSession().step).toBe('welcome');
  });

  it('si se cierra una pausa de un toque, la portada ofrece repetirla', () => {
    const { result } = renderHook(() => useSession());
    act(() => void result.current.startQuick(collectionCheckInFields(FIRST)));
    expect(createInitialSession()).toMatchObject({
      step: 'welcome',
      checkIn: { voiceVariant: 'leonardo', ...collectionCheckInFields(FIRST) },
    });
  });

  it('un valor guardado desconocido queda sin elegir', () => {
    localStorage.setItem(
      GUEST_PROGRESS_KEY,
      JSON.stringify({
        ...SAVED,
        guest: true,
        intention: 'xx',
        style: 'zz',
        moment: 7,
      }),
    );
    expect(loadGuestProgress()).toMatchObject({
      intention: '',
      style: '',
      moment: '',
      experience: 'basica',
    });
  });

  it('no cuenta una pausa que se cerró sin escuchar', () => {
    const { result } = renderHook(() => useSession());
    act(() => void result.current.startQuick(collectionCheckInFields(FIRST)));
    act(() => result.current.setStep('feedback'));
    expect(loadGuestProgress()).toMatchObject({
      meditationCount: 0,
      meditationCompleted: false,
    });
  });

  it('guarda la voz elegida al final cuando hay permiso para preferencias', () => {
    const { result } = renderHook(() => useSession());
    act(() => {
      result.current.updateConsent({ savePreferences: true });
      result.current.updateCheckIn({ style: 'autocompasion' });
      result.current.updateCheckIn({ voiceVariant: 'es-AR' });
    });
    expect(loadPreferences()?.voiceVariant).toBe('es-AR');
  });

  it('después de borrar, la sesión figura vacía también con la voz de Leonardo', () => {
    const { result } = renderHook(() => useSession());
    act(() => result.current.deleteSession());
    expect(result.current.isSessionEmpty).toBe(true);
  });
});
