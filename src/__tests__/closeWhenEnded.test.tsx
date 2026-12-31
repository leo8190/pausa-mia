import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GeneratedScript } from '../types';
import { CLOSING_DELAY_MS, useCloseWhenEnded } from '../hooks/useCloseWhenEnded';
import {
  clearGuestProgress,
  loadGuestProgress,
  saveGuestProgress,
} from '../lib/guestProgressStorage';
import {
  getPackCode,
  hasUnheardPackPause,
  markPackDelivery,
  removePackCode,
  savePackCode,
} from '../lib/pack';
import { createAudioObservation, takeAudioHeard } from '../lib/productFunnel';

type Props = { status: string; index: number; count?: number; engine?: string };

describe('el cierre aparece solo cuando la pausa terminó', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  function setup(initialProps: Props) {
    const setStep = vi.fn();
    const view = renderHook(
      ({ status, index, count = 3, engine = 'local' }: Props) =>
        useCloseWhenEnded(
          status,
          index,
          { engine, segments: Array(count).fill({}) } as unknown as GeneratedScript,
          setStep,
        ),
      { initialProps },
    );
    return { setStep, ...view };
  }
  const wait = (ms = CLOSING_DELAY_MS) => act(() => vi.advanceTimersByTime(ms));

  it('espera un silencio y pasa al cierre una sola vez', () => {
    const { setStep, rerender } = setup({ status: 'playing', index: 2 });
    wait();
    rerender({ status: 'stopped', index: 3 });
    wait(CLOSING_DELAY_MS - 1);
    expect(setStep).not.toHaveBeenCalled();
    rerender({ status: 'stopped', index: 3 });
    wait(1);
    wait();
    expect(setStep.mock.calls).toEqual([['feedback']]);
  });

  it.each([
    ['la detuvo a la mitad', { status: 'stopped', index: 1 }],
    ['está en pausa', { status: 'paused', index: 3 }],
    ['falló', { status: 'error', index: 3 }],
    ['no hay guion', { status: 'stopped', index: 0, count: 0 }],
  ])('no se mueve si %s', (_, props) => {
    const { setStep } = setup(props);
    wait();
    expect(setStep).not.toHaveBeenCalled();
  });

  describe('con un guion de IA', () => {
    const count = () => loadGuestProgress()?.meditationCount;
    beforeEach(() => {
      takeAudioHeard();
      saveGuestProgress({
        duration: 5,
        voiceVariant: 'leonardo',
        intention: '',
        style: '',
        moment: '',
        experience: '',
        step: 'playback',
        meditationCompleted: false,
        meditationCount: 2,
      });
    });
    afterEach(() => clearGuestProgress());
    const sound = () => createAudioObservation(3, () => undefined).started(0);
    const playing = { status: 'playing', index: 2, engine: 'ai' };
    const ended = { status: 'stopped', index: 3, engine: 'ai' };

    it('no se mueve, anota la pausa una vez y avisa que terminó', () => {
      const { setStep, rerender, result } = setup(playing);
      sound();
      expect(result.current).toBe(false);
      rerender(ended);
      rerender(ended);
      wait();
      expect(result.current).toBe(true);
      expect(count()).toBe(3);
      expect(loadGuestProgress()?.meditationCompleted).toBe(true);
      expect(setStep).not.toHaveBeenCalled();
      // «Terminar mi pausa» suma sólo si queda algo sin anotar.
      expect(takeAudioHeard()).toBe(false);
    });

    it('la del paquete queda pendiente hasta que suena entera', () => {
      savePackCode('PAUSA-2345-6789-ABCD');
      markPackDelivery();
      const { rerender } = setup(playing);
      sound();
      rerender({ ...ended, index: 1 });
      expect(hasUnheardPackPause()).toBe(true);
      rerender(ended);
      expect(hasUnheardPackPause()).toBe(false);
      expect(getPackCode()).toBe('PAUSA-2345-6789-ABCD');
      removePackCode();
    });

    it('no la anota si la detuvo a la mitad o si no sonó nada', () => {
      const { rerender, result } = setup(playing);
      rerender(ended);
      expect(count()).toBe(2);
      sound();
      rerender({ ...ended, index: 1 });
      expect(result.current).toBe(false);
      expect(count()).toBe(2);
    });
  });

  it('volver a reproducir o salir de la pantalla lo cancela', () => {
    const { setStep, rerender, unmount } = setup({ status: 'stopped', index: 3 });
    wait(1000);
    rerender({ status: 'playing', index: 0 });
    wait();
    rerender({ status: 'stopped', index: 3 });
    wait(1000);
    unmount();
    wait();
    expect(setStep).not.toHaveBeenCalled();
  });

  it.each([
    ['confirma un borrado', '<div class="delete-confirm"></div>'],
    ['lee el guion', '<div class="step-body"><details open></details></div>'],
  ])('mientras %s espera, y después sigue', (_, html) => {
    const { setStep } = setup({ status: 'stopped', index: 3 });
    document.body.insertAdjacentHTML('beforeend', html);
    wait();
    wait();
    expect(setStep).not.toHaveBeenCalled();
    document.body.innerHTML = '';
    wait();
    wait();
    expect(setStep.mock.calls).toEqual([['feedback']]);
  });
});
