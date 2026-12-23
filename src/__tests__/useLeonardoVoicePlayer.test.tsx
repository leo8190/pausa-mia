import { Blob as NodeBlob } from 'node:buffer';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { useLeonardoVoicePlayer } from '../hooks/useLeonardoVoicePlayer';
import { cancelActiveSpeech } from '../lib/speechController';
const mocks = vi.hoisted(() => ({
  VoiceError: class extends Error {
    constructor(
      public readonly code: string,
      message: string,
    ) {
      super(message);
    }
  },
  synthesize: vi.fn(),
  addListener: vi.fn(),
  playAudio: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  stop: vi.fn(),
  getState: vi.fn(),
}));
vi.mock('../lib/nativeVoice', () => ({
  NativeVoice: mocks,
  isNativeAndroidVoice: () => true,
}));
vi.mock('../lib/leonardoVoice', () => ({
  LEONARDO_VOICE_ID: 'db2a543de8bd431899957059671861b4',
  LEONARDO_DELIVERY_SPEED: 0.85,
  LeonardoVoiceError: mocks.VoiceError,
  synthesizeLeonardoVoice: mocks.synthesize,
}));
const items = [{ text: 'Una pausa tranquila.', pauseAfterMs: 1200 }];
let event: (value: {
  requestId: string;
  status: 'playing' | 'paused' | 'stopped';
  currentSegmentIndex: number;
  completed?: boolean;
}) => void;
const output = () => ({
  audio: new NodeBlob([new Uint8Array([73, 68, 51, 0, 0, 0, 0, 0, 0, 0, 1])], {
    type: 'audio/mpeg',
  }),
  voiceId: 'db2a543de8bd431899957059671861b4',
  deliverySpeed: 0.85,
  provider: 'heygen',
});
beforeEach(() => {
  vi.resetAllMocks();
  mocks.synthesize.mockResolvedValue(output());
  mocks.addListener.mockImplementation((_name, handler) => {
    event = handler;
    return Promise.resolve({ remove: vi.fn().mockResolvedValue(undefined) });
  });
  for (const name of ['playAudio', 'pause', 'resume', 'stop'] as const)
    mocks[name].mockResolvedValue(undefined);
});
afterEach(cleanup);
async function ready() {
  const hook = renderHook(() => useLeonardoVoicePlayer());
  await waitFor(() => expect(hook.result.current.nativeReady).toBe(true));
  return hook;
}
describe('approved Leonardo voice playback', () => {
  it('retains verified parts after a failure and retries only the missing text on request', async () => {
    const parts = [
      { text: 'Primera parte.', pauseAfterMs: 1000 },
      { text: 'Segunda parte.', pauseAfterMs: 1000 },
    ];
    mocks.synthesize
      .mockResolvedValueOnce(output())
      .mockRejectedValueOnce(new Error('offline'));
    const hook = await ready();
    act(() => hook.result.current.play(parts, true));
    await waitFor(() => expect(hook.result.current.state.status).toBe('error'));
    expect(mocks.synthesize).toHaveBeenCalledTimes(2);
    expect(mocks.playAudio).not.toHaveBeenCalled();

    act(() => hook.result.current.play(parts, true));
    await waitFor(() => expect(mocks.playAudio).toHaveBeenCalledTimes(1));
    expect(mocks.synthesize.mock.calls.map((call) => call[0])).toEqual([
      parts[0].text,
      parts[1].text,
      parts[1].text,
    ]);
    expect(mocks.synthesize.mock.calls[2][1].charsToGenerate).toBe(
      parts[1].text.length,
    );
    expect(mocks.playAudio.mock.calls[0][0].segments).toHaveLength(2);
  });
  it('requires consent again before requesting missing parts', async () => {
    const parts = [
      { text: 'Primera parte.', pauseAfterMs: 1000 },
      { text: 'Segunda parte.', pauseAfterMs: 1000 },
    ];
    mocks.synthesize
      .mockResolvedValueOnce(output())
      .mockRejectedValueOnce(new Error('offline'));
    const hook = await ready();
    act(() => hook.result.current.play(parts, true));
    await waitFor(() => expect(hook.result.current.state.status).toBe('error'));
    act(() => hook.result.current.play(parts, false));
    expect(mocks.synthesize).toHaveBeenCalledTimes(2);
    expect(mocks.playAudio).not.toHaveBeenCalled();
  });
  it.each([false, true])(
    'discards cached parts for a changed script (same array=%s)',
    async (mutate) => {
      const parts = [
        { text: 'Primera parte.', pauseAfterMs: 1000 },
        { text: 'Segunda parte.', pauseAfterMs: 1000 },
      ];
      mocks.synthesize
        .mockResolvedValueOnce(output())
        .mockRejectedValueOnce(new Error('offline'));
      const hook = await ready();
      act(() => hook.result.current.play(parts, true));
      await waitFor(() => expect(hook.result.current.state.status).toBe('error'));
      const changed = mutate ? parts : parts.map((part) => ({ ...part }));
      changed[0].text = 'Un guion distinto.';
      act(() => hook.result.current.play(changed, true));
      await waitFor(() => expect(mocks.playAudio).toHaveBeenCalledTimes(1));
      expect(mocks.synthesize.mock.calls.map((call) => call[0])).toEqual([
        'Primera parte.',
        'Segunda parte.',
        'Un guion distinto.',
        'Segunda parte.',
      ]);
    },
  );
  it('retains successful parts on cancellation but ignores the late pending response', async () => {
    const parts = [
      { text: 'Primera parte.', pauseAfterMs: 1000 },
      { text: 'Segunda parte.', pauseAfterMs: 1000 },
    ];
    let finish!: (value: ReturnType<typeof output>) => void;
    mocks.synthesize.mockResolvedValueOnce(output()).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const hook = await ready();
    act(() => hook.result.current.play(parts, true));
    await waitFor(() => expect(mocks.synthesize).toHaveBeenCalledTimes(2));
    const signal = mocks.synthesize.mock.calls[1][1].signal;
    act(() => hook.result.current.stop());
    expect(signal.aborted).toBe(true);
    await act(async () => finish(output()));
    expect(mocks.playAudio).not.toHaveBeenCalled();
    act(() => hook.result.current.play(parts, true));
    await waitFor(() => expect(mocks.playAudio).toHaveBeenCalledTimes(1));
    expect(mocks.synthesize.mock.calls.map((call) => call[0])).toEqual([
      parts[0].text,
      parts[1].text,
      parts[1].text,
    ]);
    expect(mocks.playAudio.mock.calls[0][0].segments).toHaveLength(2);
  });
  it('forgets partial audio when the session player is unmounted', async () => {
    const parts = [
      { text: 'Primera parte.', pauseAfterMs: 1000 },
      { text: 'Segunda parte.', pauseAfterMs: 1000 },
    ];
    mocks.synthesize
      .mockResolvedValueOnce(output())
      .mockRejectedValueOnce(new Error('offline'));
    const hook = await ready();
    act(() => hook.result.current.play(parts, true));
    await waitFor(() => expect(hook.result.current.state.status).toBe('error'));
    hook.unmount();
    const another = await ready();
    act(() => another.result.current.play(parts, true));
    await waitFor(() => expect(mocks.playAudio).toHaveBeenCalledTimes(1));
    expect(mocks.synthesize.mock.calls.map((call) => call[0])).toEqual([
      parts[0].text,
      parts[1].text,
      parts[0].text,
      parts[1].text,
    ]);
  });
  it('does not send a script or audio without per-session consent', async () => {
    const hook = await ready();
    act(() => hook.result.current.play(items, false));
    expect(mocks.synthesize).not.toHaveBeenCalled();
    expect(mocks.playAudio).not.toHaveBeenCalled();
  });
  it('routes only approved prepared audio to Android, at native 1x without resynthesis', async () => {
    const hook = await ready();
    act(() => hook.result.current.play(items, true));
    await waitFor(() => expect(mocks.playAudio).toHaveBeenCalledTimes(1));
    expect(mocks.synthesize).toHaveBeenCalledWith(
      items[0].text,
      expect.objectContaining({ consent: true, signal: expect.any(AbortSignal) }),
    );
    expect(mocks.playAudio.mock.calls[0][0]).toMatchObject({
      voiceId: 'db2a543de8bd431899957059671861b4',
      deliverySpeed: 0.85,
      segments: [{ contentType: 'audio/mpeg', pauseAfterMs: 1200 }],
    });
    expect(hook.result.current.state.status).toBe('ready');
    const id = mocks.playAudio.mock.calls[0][0].requestId;
    act(() => event({ requestId: id, status: 'playing', currentSegmentIndex: 0 }));
    expect(hook.result.current.state.status).toBe('playing');
  });
  it('ignores obsolete playback events after stop and preserves audio for an explicit restart', async () => {
    const hook = await ready();
    act(() => hook.result.current.play(items, true));
    await waitFor(() => expect(mocks.playAudio).toHaveBeenCalledTimes(1));
    const old = mocks.playAudio.mock.calls[0][0].requestId;
    act(() => hook.result.current.stop());
    act(() => event({ requestId: old, status: 'playing', currentSegmentIndex: 0 }));
    expect(hook.result.current.state.status).toBe('stopped');
    act(() => hook.result.current.play(items, true));
    await waitFor(() => expect(mocks.playAudio).toHaveBeenCalledTimes(2));
    expect(mocks.synthesize).toHaveBeenCalledTimes(1);
    expect(mocks.playAudio.mock.calls[1][0].requestId).not.toBe(old);
  });
  it('cancels pending synthesis on deletion without accepting late audio', async () => {
    let complete!: (value: ReturnType<typeof output>) => void;
    mocks.synthesize.mockReturnValue(
      new Promise((resolve) => {
        complete = resolve;
      }),
    );
    const hook = await ready();
    act(() => hook.result.current.play(items, true));
    await waitFor(() => expect(mocks.synthesize).toHaveBeenCalledTimes(1));
    const signal = mocks.synthesize.mock.calls[0][1].signal;
    act(() => cancelActiveSpeech());
    expect(signal.aborted).toBe(true);
    await act(async () => complete(output()));
    expect(mocks.playAudio).not.toHaveBeenCalled();
    expect(hook.result.current.state.status).toBe('stopped');
  });
  it('does not substitute or retry after provider failure', async () => {
    mocks.synthesize.mockRejectedValue(new Error('unavailable'));
    const hook = await ready();
    act(() => hook.result.current.play(items, true));
    await waitFor(() => expect(hook.result.current.state.status).toBe('error'));
    expect(mocks.synthesize).toHaveBeenCalledTimes(1);
    expect(mocks.playAudio).not.toHaveBeenCalled();
  });
  it('tells guests to sign in instead of showing a generic failure', async () => {
    mocks.synthesize.mockRejectedValue(
      new mocks.VoiceError(
        'auth_required',
        'Para escuchar la voz de Leonardo, ingresá a tu cuenta.',
      ),
    );
    const hook = await ready();
    act(() => hook.result.current.play(items, true));
    await waitFor(() => expect(hook.result.current.state.status).toBe('error'));
    expect(hook.result.current.state.error).toContain('ingresá a tu cuenta');
    expect(mocks.playAudio).not.toHaveBeenCalled();
  });
  it('rejects invalid segments before any billed generation', async () => {
    const hook = await ready();
    act(() =>
      hook.result.current.play([{ text: 'x'.repeat(801), pauseAfterMs: 0 }], true),
    );
    await waitFor(() => expect(hook.result.current.state.status).toBe('error'));
    expect(mocks.synthesize).not.toHaveBeenCalled();
  });
  it('checks the whole remaining script before preparing each paid segment', async () => {
    const hook = await ready();
    const parts = [
      { text: 'Primera parte.', pauseAfterMs: 1000 },
      { text: 'Segunda parte.', pauseAfterMs: 1000 },
    ];
    act(() => hook.result.current.play(parts, true));
    await waitFor(() => expect(mocks.playAudio).toHaveBeenCalledTimes(1));
    expect(mocks.synthesize.mock.calls.map((call) => call[1].charsToGenerate)).toEqual([
      parts[0].text.length + parts[1].text.length,
      parts[1].text.length,
    ]);
  });
  it('requests recorded phrases four at a time and generated ones alone, in order', async () => {
    const texts = [
      'Podés darte este momento, sin apuro.',
      'Distraerte no es un error. Es parte de la práctica.',
      'Reunir la atención es volver, no apretar.',
      'Nada de lo que aparece necesita una respuesta tuya ahora.',
      'Irse y volver es el movimiento normal de cualquier práctica.',
      'Gracias por darte este rato, Zoe.',
    ];
    let active = 0;
    const together: number[] = [];
    mocks.synthesize.mockImplementation(async () => {
      active++;
      await Promise.resolve();
      together.push(active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return output();
    });
    const hook = await ready();
    const parts = texts.map((text) => ({ text, pauseAfterMs: 0 }));
    act(() => hook.result.current.play(parts, true));
    await waitFor(() => expect(mocks.playAudio).toHaveBeenCalledTimes(1));
    expect(mocks.synthesize.mock.calls.map((call) => call[0])).toEqual(texts);
    expect(together).toEqual([4, 4, 4, 4, 1, 1]);
    expect(mocks.playAudio.mock.calls[0][0].segments).toHaveLength(6);
  });
  it('does not count phrases that are already recorded', async () => {
    const hook = await ready();
    const parts = [
      { text: 'Podés darte este momento, sin apuro.', pauseAfterMs: 1000 },
      { text: 'Gracias por este rato, Zoe.', pauseAfterMs: 1000 },
      { text: 'Distraerte no es un error. Es parte de la práctica.', pauseAfterMs: 0 },
    ];
    act(() => hook.result.current.play(parts, true));
    await waitFor(() => expect(mocks.playAudio).toHaveBeenCalledTimes(1));
    expect(mocks.synthesize.mock.calls.map((call) => call[1].charsToGenerate)).toEqual([
      parts[1].text.length,
      parts[1].text.length,
      0,
    ]);
  });
});
