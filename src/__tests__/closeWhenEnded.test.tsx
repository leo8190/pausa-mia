import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GeneratedScript } from '../types';
import { CLOSING_DELAY_MS, useCloseWhenEnded } from '../hooks/useCloseWhenEnded';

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
    ['el guion es de IA', { status: 'stopped', index: 3, engine: 'ai' }],
  ])('no se mueve si %s', (_, props) => {
    const { setStep } = setup(props);
    wait();
    expect(setStep).not.toHaveBeenCalled();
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
