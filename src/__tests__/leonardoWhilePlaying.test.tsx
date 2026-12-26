import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLeonardoVoicePlayer } from '../hooks/useLeonardoVoicePlayer';
import recordedPhrases from '../lib/recordedPhrases.json';
import { LeonardoVoiceError, type LeonardoAudio } from '../lib/leonardoVoice';

const synthesize = vi.hoisted(() => vi.fn());
vi.mock('../lib/leonardoVoice', async (original) => ({
  ...(await original<typeof import('../lib/leonardoVoice')>()),
  synthesizeLeonardoVoice: synthesize,
}));

/** Reproductor de mentira: cada parte «suena» hasta que la prueba la termina. */
class FakeAudio {
  static last: FakeAudio;
  static played: string[] = [];
  src = '';
  ended = false;
  onplaying: (() => void) | null = null;
  onended: (() => void) | null = null;
  onpause: (() => void) | null = null;
  constructor() {
    FakeAudio.last = this;
  }
  play() {
    FakeAudio.played.push(this.src);
    this.onplaying?.();
    return Promise.resolve();
  }
  pause() {}
  setAttribute() {}
  removeAttribute() {}
}

const items = Array.from({ length: 7 }, (_, i) => ({
  text: `Frase nueva número ${i}.`,
  pauseAfterMs: 1000,
}));
let pending: {
  text: string;
  done: (part?: object) => void;
  fail: (e: Error) => void;
}[];
const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));
const deliver = async (part: object = { remainingChars: 9999 }) => {
  pending.shift()!.done(part);
  await flush();
};
const finishPart = async () => {
  act(() => FakeAudio.last.onended?.());
  await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
};
const start = () => {
  const hook = renderHook(() => useLeonardoVoicePlayer());
  act(() => hook.result.current.play(items, true));
  return hook.result;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('Audio', FakeAudio);
  FakeAudio.played = [];
  let n = 0;
  URL.createObjectURL = vi.fn(() => `parte-${n++}`);
  URL.revokeObjectURL = vi.fn();
  pending = [];
  synthesize.mockReset().mockImplementation(
    (text: string) =>
      new Promise<LeonardoAudio>((resolve, reject) =>
        pending.push({
          text,
          done: (part) =>
            resolve({ audio: new Blob(['x']), ...part } as unknown as LeonardoAudio),
          fail: reject,
        }),
      ),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('la voz de Leonardo se prepara mientras suena', () => {
  it('empieza con la primera parte, espera la que falta y termina entera', async () => {
    const player = start();
    await flush();
    expect(player.current.state.status).toBe('preparing');
    await deliver();
    expect(player.current.state.status).toBe('playing');
    for (let i = 0; i < 3; i++) await deliver();

    for (let i = 0; i < 4; i++) await finishPart();
    expect(FakeAudio.played).toHaveLength(4);
    expect(player.current.state.waiting).toBe(true);
    await deliver();
    expect(player.current.state.waiting).toBe(false);
    expect(FakeAudio.played).toHaveLength(5);
    expect(player.current.state.currentSegmentIndex).toBe(4);

    await deliver();
    await deliver();
    for (let i = 0; i < 3; i++) await finishPart();
    expect(FakeAudio.played).toHaveLength(7);
    expect(player.current.state).toMatchObject({
      status: 'stopped',
      currentSegmentIndex: 7,
    });
  });

  it('en pausa no arranca sola cuando llega la parte que faltaba', async () => {
    const player = start();
    for (let i = 0; i < 4; i++) await deliver();
    for (let i = 0; i < 4; i++) await finishPart();
    act(() => player.current.pause());
    await deliver();
    expect(FakeAudio.played).toHaveLength(4);
    act(() => player.current.resume());
    expect(FakeAudio.played).toHaveLength(5);
  });

  it('si se corta, suena lo que ya está y después sigue desde ahí', async () => {
    const player = start();
    for (let i = 0; i < 4; i++) await deliver();
    pending.shift()!.fail(new Error('sin conexión'));
    await flush();
    expect(player.current.state.status).toBe('playing');
    for (let i = 0; i < 4; i++) await finishPart();
    expect(player.current.state).toMatchObject({
      status: 'error',
      error: expect.stringContaining('seguir desde acá'),
    });

    act(() => player.current.play(items, true));
    await flush();
    for (let i = 0; i < 3; i++) await deliver();
    expect(player.current.state).toMatchObject({
      status: 'playing',
      currentSegmentIndex: 4,
    });
    // Lo que ya se había generado no se vuelve a pedir ni a pagar.
    expect(synthesize.mock.calls.map(([text]) => text)).toEqual([
      ...items.slice(0, 5).map(({ text }) => text),
      ...items.slice(4).map(({ text }) => text),
    ]);
  });

  it('con dos cortes seguidos no vuelve a empezar de cero', async () => {
    const player = start();
    for (let i = 0; i < 4; i++) await deliver();
    pending.shift()!.fail(new Error('sin conexión'));
    await flush();
    for (let i = 0; i < 4; i++) await finishPart();
    // El reintento también falla, antes de que suene nada.
    act(() => player.current.play(items, true));
    await flush();
    pending.shift()!.fail(new Error('sin conexión'));
    await flush();
    expect(player.current.state.status).toBe('error');
    // Y detenerlo mientras prepara tampoco pierde el lugar.
    act(() => player.current.play(items, true));
    act(() => player.current.stop());
    await flush();
    pending = [];

    act(() => player.current.play(items, true));
    await flush();
    for (let i = 0; i < 3; i++) await deliver();
    expect(player.current.state).toMatchObject({
      status: 'playing',
      currentSegmentIndex: 4,
    });
    expect(FakeAudio.played).toHaveLength(5);
  });

  it('pausar y seguir desde los controles del reproductor no la deja muda', async () => {
    const player = start();
    for (let i = 0; i < 4; i++) await deliver();
    act(() => FakeAudio.last.onpause?.());
    expect(player.current.state.status).toBe('paused');
    act(() => FakeAudio.last.onplaying?.());
    expect(player.current.state.status).toBe('playing');
    await finishPart();
    expect(FakeAudio.played).toHaveLength(2);
    act(() => player.current.stop());
  });

  it('si hoy no alcanza para la pausa entera, avisa antes de empezar', async () => {
    const player = start();
    await deliver({ remainingChars: 10 });
    expect(player.current.state).toMatchObject({
      status: 'error',
      error: expect.stringContaining('llegó a su límite'),
    });
    expect(FakeAudio.played).toEqual([]);
    expect(synthesize).toHaveBeenCalledOnce();
  });

  it('si empieza con una frase grabada, espera a conocer el cupo', async () => {
    const hook = renderHook(() => useLeonardoVoicePlayer());
    const recorded = { text: recordedPhrases[0], pauseAfterMs: 1000 };
    act(() => hook.result.current.play([recorded, ...items], true));
    await deliver({});
    expect(FakeAudio.played).toEqual([]);
    await deliver({ remainingChars: 5 });
    expect(FakeAudio.played).toEqual([]);
    expect(hook.result.current.state).toMatchObject({
      status: 'error',
      error: expect.stringContaining('llegó a su límite'),
    });
  });

  it('si el servicio pide esperar, espera y repite esa parte', async () => {
    const player = start();
    pending.shift()!.fail(new LeonardoVoiceError('busy', 'ocupado', 20_000));
    await flush();
    await act(async () => void (await vi.advanceTimersByTimeAsync(19_000)));
    expect(synthesize).toHaveBeenCalledOnce();
    await act(async () => void (await vi.advanceTimersByTimeAsync(1_000)));
    expect(synthesize.mock.calls.map(([text]) => text)).toEqual([
      items[0].text,
      items[0].text,
    ]);
    expect(player.current.state.status).toBe('preparing');
    act(() => player.current.stop());
  });
});
