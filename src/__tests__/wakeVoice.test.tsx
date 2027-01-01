import { cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WelcomeStep } from '../components/WelcomeStep';
import { useSession } from '../hooks/useSession';

const VOICE = 'https://voice.example.test';
const fetchMock = vi.fn();
const voiceCalls = () =>
  fetchMock.mock.calls.filter(([url]) => String(url).startsWith(VOICE));

function openHome(voiceVariant?: 'es-AR') {
  const { result } = renderHook(() => useSession());
  const sessionApi = voiceVariant
    ? {
        ...result.current,
        session: {
          ...result.current.session,
          checkIn: { ...result.current.session.checkIn, voiceVariant },
        },
      }
    : result.current;
  return render(<WelcomeStep sessionApi={sessionApi as typeof result.current} />);
}

describe('despertar el servidor de voz desde la portada', () => {
  beforeEach(() => {
    localStorage.clear();
    fetchMock.mockReset().mockRejectedValue(new TypeError('sin conexión'));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('VITE_LEONARDO_TTS_ENDPOINT', VOICE);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('hace un solo pedido, sin datos ni generación, aunque falle', () => {
    openHome();
    expect(voiceCalls()).toHaveLength(1);
    const [url, init] = voiceCalls()[0];
    expect(url).toBe(`${VOICE}/health`);
    expect(init).toEqual({
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    });
  });

  it('no llama si la persona usa otra voz o no hay servicio', () => {
    openHome('es-AR');
    expect(voiceCalls()).toHaveLength(0);
    cleanup();
    vi.stubEnv('VITE_LEONARDO_TTS_ENDPOINT', '');
    openHome();
    expect(voiceCalls()).toHaveLength(0);
  });
});
