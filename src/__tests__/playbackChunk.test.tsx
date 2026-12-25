import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { loadPlaybackStep, prefetchPlaybackStep } from '../lib/playbackChunk';
import App from '../App';
import { clearGuestProgress } from '../lib/guestProgressStorage';

describe('playbackChunk', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('loadPlaybackStep resuelve el módulo con PlaybackStep', async () => {
    const mod = await loadPlaybackStep();
    expect(mod).toHaveProperty('PlaybackStep');
    expect(typeof mod.PlaybackStep).toBe('function');
  });

  it('prefetchPlaybackStep no lanza', () => {
    expect(() => prefetchPlaybackStep()).not.toThrow();
  });
});

describe('App con PlaybackStep diferido', () => {
  beforeEach(() => {
    clearGuestProgress();
    vi.stubEnv('VITE_ARGENTINE_TTS_ENDPOINT', '');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ aiEnabled: false }),
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('el atajo Empezar ahora llega a reproducción con el chunk lazy', async () => {
    render(<App />);
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole('button', { name: /empezar gratis/i }));
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: /permito usar mis respuestas de esta sesión únicamente/i,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: /^continuar$/i }));

    fireEvent.click(screen.getByLabelText(/ahora, en este momento/i));
    fireEvent.click(screen.getByLabelText(/calmar el ritmo/i));
    fireEvent.click(screen.getByLabelText(/experiencia básica/i));
    fireEvent.click(screen.getByLabelText(/respiración natural/i));
    fireEvent.click(screen.getByRole('button', { name: /empezar ahora/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 2, name: /^reproducción$/i }),
      ).toBeInTheDocument();
    });
  });
});
