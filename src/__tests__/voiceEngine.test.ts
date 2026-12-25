import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkNeuralEngineBrowserSupport,
  checkRemoteWavPlaybackSupport,
  checkWebSpeechEngineSupport,
  DEFAULT_ES_AR_VOICE_URL,
  ES_AR_VOICE_APPROX_SIZE_MB,
  loadAndCacheNeuralVoiceModel,
  getNeuralVoiceModelUrl,
  hasVerifiedNeuralVoiceInSession,
  resetNeuralVoiceVerificationForTests,
  synthesizeArgentineVoice,
} from '../lib/voiceEngine';
import { resetArgentineVoiceSessionForTests } from '../lib/voiceEngine';

describe('voiceEngine', () => {
  it('reports web speech as supported in the test environment (jsdom mock)', () => {
    expect(checkWebSpeechEngineSupport()).toBe(true);
  });

  it('still supports neural Piper without AudioContext (WAV usa HTMLAudioElement)', () => {
    const original = (window as unknown as { AudioContext?: unknown }).AudioContext;
    delete (window as unknown as { AudioContext?: unknown }).AudioContext;
    Object.defineProperty(window, 'caches', {
      configurable: true,
      value: { open: vi.fn(), match: vi.fn() },
    });
    expect(checkNeuralEngineBrowserSupport()).toBe(true);
    if (original) {
      (window as unknown as { AudioContext?: unknown }).AudioContext = original;
    }
  });

  it('does not claim neural support without Cache Storage', () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'caches');
    // @ts-expect-error intentional deletion for capability probe
    delete window.caches;
    expect(checkNeuralEngineBrowserSupport()).toBe(false);
    if (descriptor) {
      Object.defineProperty(window, 'caches', descriptor);
    } else {
      Object.defineProperty(window, 'caches', {
        configurable: true,
        value: { open: vi.fn(), match: vi.fn() },
      });
    }
  });

  it('detects neural engine browser support when required APIs exist', () => {
    Object.defineProperty(window, 'caches', {
      configurable: true,
      value: { open: vi.fn(), match: vi.fn() },
    });
    expect(typeof TextDecoder).toBe('function');
    expect(checkNeuralEngineBrowserSupport()).toBe(true);
  });

  it('detects remote WAV playback support via HTMLAudioElement without network', () => {
    expect(checkRemoteWavPlaybackSupport()).toBe(true);
  });

  it('reports no remote WAV support when neither Audio nor HTMLAudioElement exists', () => {
    const globalScope = globalThis as unknown as {
      Audio?: unknown;
      HTMLAudioElement?: unknown;
    };
    const originalAudio = globalScope.Audio;
    const originalHtmlAudio = globalScope.HTMLAudioElement;
    const restoreAudio =
      originalAudio === undefined
        ? () => {
            delete globalScope.Audio;
          }
        : () => {
            globalScope.Audio = originalAudio;
          };
    const restoreHtmlAudio =
      originalHtmlAudio === undefined
        ? () => {
            delete globalScope.HTMLAudioElement;
          }
        : () => {
            globalScope.HTMLAudioElement = originalHtmlAudio;
          };

    try {
      delete globalScope.Audio;
      delete globalScope.HTMLAudioElement;
      expect(checkRemoteWavPlaybackSupport()).toBe(false);
    } finally {
      restoreAudio();
      restoreHtmlAudio();
    }
  });

  it('keeps remote WAV support when canPlayType is unavailable but Audio exists', () => {
    class MockAudioWithoutCanPlayType {}
    const globalScope = globalThis as unknown as {
      Audio?: unknown;
      HTMLAudioElement?: unknown;
    };
    const originalAudio = globalScope.Audio;
    const originalHtmlAudio = globalScope.HTMLAudioElement;
    const restoreAudio =
      originalAudio === undefined
        ? () => {
            delete globalScope.Audio;
          }
        : () => {
            globalScope.Audio = originalAudio;
          };
    const restoreHtmlAudio =
      originalHtmlAudio === undefined
        ? () => {
            delete globalScope.HTMLAudioElement;
          }
        : () => {
            globalScope.HTMLAudioElement = originalHtmlAudio;
          };

    try {
      globalScope.Audio = MockAudioWithoutCanPlayType as unknown as typeof Audio;
      globalScope.HTMLAudioElement = class {} as unknown as typeof HTMLAudioElement;
      expect(checkRemoteWavPlaybackSupport()).toBe(true);
    } finally {
      restoreAudio();
      restoreHtmlAudio();
    }
  });

  it('uses the real es_AR-daniela-high model from rhasspy/piper-voices by default', () => {
    expect(getNeuralVoiceModelUrl()).toBe(DEFAULT_ES_AR_VOICE_URL);
    expect(getNeuralVoiceModelUrl()).toContain('rhasspy/piper-voices');
    expect(getNeuralVoiceModelUrl()).toContain('es_AR-daniela-high.onnx');
  });

  it('documents the real approximate download size', () => {
    expect(ES_AR_VOICE_APPROX_SIZE_MB).toBeGreaterThan(0);
  });

  describe('verificación de la voz neuronal', () => {
    beforeEach(() => {
      Object.defineProperty(window, 'caches', {
        configurable: true,
        value: { open: vi.fn(), match: vi.fn() },
      });
      resetNeuralVoiceVerificationForTests();
      vi.stubEnv('VITE_ARGENTINE_TTS_ENDPOINT', '');
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      resetNeuralVoiceVerificationForTests();
    });

    it('marks the neural engine as available only after a real synthesis produced a Blob', async () => {
      expect(hasVerifiedNeuralVoiceInSession()).toBe(false);

      const fakeOrt = {
        env: { wasm: {} },
        InferenceSession: {
          create: vi.fn().mockResolvedValue({
            run: vi.fn().mockResolvedValue({
              output: { data: new Float32Array([0, 0.1, -0.1]) },
            }),
          }),
        },
        Tensor: class {},
      };
      vi.doMock('onnxruntime-web/wasm', () => ({ default: fakeOrt }));

      const configBlob = JSON.stringify({
        audio: { sample_rate: 22050 },
        espeak: { voice: 'es-419' },
        inference: { noise_scale: 0.667, length_scale: 1, noise_w: 0.8 },
        speaker_id_map: {},
      });

      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation((url: string) => {
          if (url.endsWith('.json')) {
            return Promise.resolve({
              ok: true,
              headers: new Map([['Content-Length', String(configBlob.length)]]),
              body: null,
              arrayBuffer: () =>
                Promise.resolve(new TextEncoder().encode(configBlob).buffer),
            });
          }
          return Promise.resolve({
            ok: true,
            headers: new Map([['Content-Length', '12']]),
            body: null,
            arrayBuffer: () => Promise.resolve(new ArrayBuffer(12)),
          });
        }),
      );
      Object.defineProperty(window, 'caches', {
        configurable: true,
        value: {
          open: vi.fn().mockResolvedValue({
            match: vi.fn().mockResolvedValue(undefined),
            put: vi.fn(),
          }),
        },
      });

      const globalScope = globalThis as unknown as {
        createPiperPhonemize?: (
          moduleArg?: Record<string, unknown>,
        ) => Promise<{ callMain: (args: string[]) => void }>;
      };
      globalScope.createPiperPhonemize = vi.fn().mockImplementation((moduleArg) => {
        return Promise.resolve({
          callMain: () => {
            (moduleArg as { print: (data: string) => void }).print(
              JSON.stringify({ phoneme_ids: [1, 2, 3] }),
            );
          },
        });
      });

      await resetArgentineVoiceSessionForTests();
      const blob = await synthesizeArgentineVoice('Hola');
      expect(blob).toBeInstanceOf(Blob);
      expect(hasVerifiedNeuralVoiceInSession()).toBe(true);

      delete globalScope.createPiperPhonemize;
      await resetArgentineVoiceSessionForTests();
      vi.doUnmock('onnxruntime-web/wasm');
    });
  });

  describe('model cache writes', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('stores the downloaded buffer without explicit slicing copy', async () => {
      const downloaded = new ArrayBuffer(6);
      const put = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(window, 'caches', {
        configurable: true,
        value: {
          open: vi.fn().mockResolvedValue({
            match: vi.fn().mockResolvedValue(undefined),
            put,
          }),
        },
      });

      const responseBodies: unknown[] = [];
      class MockResponse {
        constructor(body: unknown) {
          responseBodies.push(body);
        }
      }
      vi.stubGlobal('Response', MockResponse as unknown as typeof Response);
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          headers: { get: () => null },
          body: null,
          arrayBuffer: () => Promise.resolve(downloaded),
        }),
      );

      const result = await loadAndCacheNeuralVoiceModel(
        'https://example.com/model.onnx',
      );
      expect(result).toBe(downloaded);
      expect(put).toHaveBeenCalledTimes(1);
      expect(responseBodies).toEqual([downloaded]);
    });
  });
});
