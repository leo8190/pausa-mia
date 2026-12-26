import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScriptSegment } from '../types';
import {
  NativeVoice,
  isNativeAndroidVoice,
  type NativeVoiceEvent,
} from '../lib/nativeVoice';
import {
  LEONARDO_DELIVERY_SPEED,
  LEONARDO_VOICE_ID,
  LeonardoVoiceError,
  limitReachedError,
  synthesizeLeonardoVoice,
} from '../lib/leonardoVoice';
import { registerSpeechCancel } from '../lib/speechController';
import { createAudioObservation } from '../lib/productFunnel';
import { charsToGenerate, nextBatchSize } from '../lib/recordedPhrases';

type Status =
  | 'idle'
  | 'preparing'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'stopped'
  | 'error'
  | 'needs-native-play';
let serial = 0;
/**
 * En el navegador la pausa empieza con estas partes listas y el resto se prepara mientras
 * suena. Medido con la voz real: cada parte tarda unos 6 s en llegar y dura unos 15, con su
 * silencio. Si una se demora, sólo se alarga el silencio.
 */
const READY_TO_START = 1;
const MAX_BUSY_WAITS = 3;
const PREPARE_ERROR =
  'No pudimos preparar la voz de Leonardo. Podés volver a intentar o leer el guion.';

const waitFor = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const cancel = () => {
      clearTimeout(id);
      reject(new LeonardoVoiceError('aborted', 'Preparación de voz cancelada.'));
    };
    const id = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    if (signal.aborted) cancel();
    else signal.addEventListener('abort', cancel, { once: true });
  });

/** Repite sólo si el servicio pidió esperar: ahí todavía no generó ni cobró nada. */
async function synthesizeWhenFree(
  text: string,
  options: { consent: boolean; signal: AbortSignal; charsToGenerate: number },
) {
  for (let waits = 0; ; waits += 1) {
    try {
      return await synthesizeLeonardoVoice(text, options);
    } catch (error) {
      if (
        !(error instanceof LeonardoVoiceError) ||
        error.code !== 'busy' ||
        waits >= MAX_BUSY_WAITS
      )
        throw error;
      await waitFor(error.retryAfterMs ?? 10_000, options.signal);
    }
  }
}
export function useLeonardoVoicePlayer() {
  const native = isNativeAndroidVoice();
  const [state, setState] = useState({
    status: 'idle' as Status,
    currentSegmentIndex: 0,
    completed: 0,
    error: null as string | null,
    /** Suena, pero la parte que sigue todavía no llegó. */
    waiting: false,
  });
  const [nativeReady, setNativeReady] = useState(!native);
  const request = useRef<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  const cache = useRef<Blob[]>([]);
  const scripts = useRef<ScriptSegment[]>([]);
  const scriptSnapshot = useRef<ScriptSegment[]>([]);
  const index = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pauseStarted = useRef(0);
  const remainingPause = useRef(0);
  const between = useRef(false);
  const paused = useRef(false);
  /** Parte que toca y todavía no llegó. */
  const waiting = useRef<number | null>(null);
  /** Falló la preparación con la pausa sonando: se avisa al terminar lo que ya está. */
  const prepareError = useRef<string | null>(null);
  /** Dónde se cortó, para seguir desde ahí. */
  const resumeAt = useRef(0);
  const observed = useRef(-1);
  const observation = useRef<ReturnType<typeof createAudioObservation> | null>(null);
  const next = useRef<(i: number) => void>(() => {});
  const release = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (audio.current) {
      audio.current.onplaying = null;
      audio.current.onended = null;
      audio.current.onerror = null;
      audio.current.onpause = null;
      audio.current.pause();
      audio.current.removeAttribute('src');
    }
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
    between.current = false;
    paused.current = false;
    waiting.current = null;
    prepareError.current = null;
  }, []);
  const stop = useCallback(() => {
    request.current = null;
    abort.current?.abort();
    observation.current?.invalidate();
    release();
    if (native) void NativeVoice.stop().catch(() => {});
    setState((previous) => ({ ...previous, status: 'stopped' }));
  }, [native, release]);
  const markStarted = useCallback((i: number) => {
    if (observed.current === i) return;
    if (i !== observed.current + 1) observation.current?.invalidate();
    if (observed.current >= 0) observation.current?.ended(observed.current);
    observed.current = i;
    observation.current?.started(i);
  }, []);
  useEffect(() => {
    let disposed = false;
    let remove: (() => Promise<void>) | undefined;
    const onState = (event: NativeVoiceEvent) => {
      if (disposed || !request.current || event.requestId !== request.current) return;
      if (event.status === 'playing') markStarted(event.currentSegmentIndex);
      if (event.completed) {
        if (observed.current >= 0) observation.current?.ended(observed.current);
        observation.current?.complete();
        request.current = null;
      }
      if (event.status === 'error') {
        observation.current?.failed();
        request.current = null;
      }
      setState((previous) => ({
        ...previous,
        status: event.status,
        currentSegmentIndex: event.currentSegmentIndex,
        error:
          event.status === 'error'
            ? 'El audio se interrumpió. Podés volver a intentar.'
            : null,
      }));
    };
    if (native)
      void NativeVoice.addListener('state', onState)
        .then((listener) => {
          remove = () => listener.remove();
          if (disposed) void remove();
          else setNativeReady(true);
        })
        .catch(() => {
          if (!disposed) setNativeReady(false);
        });
    const sync = () => {
      if (native && !document.hidden)
        void NativeVoice.getState()
          .then(onState)
          .catch(() => {});
    };
    document.addEventListener('visibilitychange', sync);
    const unregister = registerSpeechCancel(stop);
    return () => {
      disposed = true;
      unregister();
      document.removeEventListener('visibilitychange', sync);
      request.current = null;
      abort.current?.abort();
      observation.current?.invalidate();
      release();
      cache.current = [];
      void remove?.();
      if (native) void NativeVoice.stop().catch(() => {});
    };
  }, [native, stop, release, markStarted]);

  const playBrowser = useCallback(
    (i: number) => {
      const id = request.current;
      if (!id || paused.current) return;
      waiting.current = null;
      if (i >= cache.current.length && i < scripts.current.length) {
        between.current = true;
        if (prepareError.current === null) {
          waiting.current = i;
          setState((p) => ({ ...p, waiting: true }));
          return;
        }
        const error = prepareError.current;
        request.current = null;
        resumeAt.current = i;
        observation.current?.failed();
        release();
        setState((p) => ({ ...p, status: 'error', error }));
        return;
      }
      if (i >= cache.current.length) {
        if (observed.current >= 0) observation.current?.ended(observed.current);
        observation.current?.complete();
        request.current = null;
        setState((p) => ({ ...p, status: 'stopped', currentSegmentIndex: i }));
        return;
      }
      const player = audio.current ?? new Audio();
      audio.current = player;
      player.onplaying = null;
      player.onended = null;
      player.onpause = null;
      player.onerror = null;
      player.pause();
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = URL.createObjectURL(cache.current[i]);
      player.src = url.current;
      player.controls = true;
      player.setAttribute('aria-label', 'Audio con la voz de Leonardo');
      player.preload = 'auto';
      player.playbackRate = 1;
      player.defaultPlaybackRate = 1;
      player.preservesPitch = true;
      index.current = i;
      between.current = false;
      player.onplaying = () => {
        if (request.current === id) {
          // También se sigue desde los controles del reproductor o los auriculares.
          if (!player.paused) paused.current = false;
          markStarted(i);
          setState((p) => ({
            ...p,
            status: 'playing',
            currentSegmentIndex: i,
            waiting: false,
          }));
        }
      };
      player.onpause = () => {
        if (request.current === id && !player.ended && !between.current) {
          paused.current = true;
          setState((p) => ({ ...p, status: 'paused' }));
        }
      };
      player.onended = () => {
        if (request.current !== id) return;
        between.current = true;
        remainingPause.current = scripts.current[i].pauseAfterMs;
        pauseStarted.current = Date.now();
        if (!paused.current)
          timer.current = setTimeout(() => {
            timer.current = null;
            next.current(i + 1);
          }, remainingPause.current);
      };
      player.onerror = () => {
        if (request.current === id) {
          request.current = null;
          abort.current?.abort();
          observation.current?.failed();
          release();
          setState((p) => ({
            ...p,
            status: 'error',
            error: 'El audio se interrumpió. Podés volver a intentar.',
          }));
        }
      };
      void player.play().catch(() => {
        if (request.current === id)
          setState((p) => ({ ...p, status: 'needs-native-play' }));
      });
    },
    [markStarted, release],
  );
  next.current = playBrowser;
  const startPrepared = useCallback(
    async (id: string, from: number) => {
      // Recién acá: si el reintento falla antes de sonar, el próximo sigue del mismo lugar.
      resumeAt.current = 0;
      observation.current = createAudioObservation(scripts.current.length);
      observed.current = -1;
      paused.current = false;
      if (native) {
        const parts = [];
        for (let i = 0; i < cache.current.length; i++) {
          const bytes = new Uint8Array(await cache.current[i].arrayBuffer());
          if (request.current !== id) return;
          let binary = '';
          for (let start = 0; start < bytes.length; start += 8192)
            binary += String.fromCharCode(...bytes.subarray(start, start + 8192));
          parts.push({
            audioBase64: btoa(binary),
            contentType: cache.current[i].type as 'audio/wav' | 'audio/mpeg',
            pauseAfterMs: scripts.current[i].pauseAfterMs,
          });
        }
        if (request.current === id)
          await NativeVoice.playAudio({
            requestId: id,
            voiceId: LEONARDO_VOICE_ID,
            deliverySpeed: LEONARDO_DELIVERY_SPEED,
            segments: parts,
          });
      } else playBrowser(from);
    },
    [native, playBrowser],
  );
  const play = useCallback(
    (items: ScriptSegment[], consent: boolean) => {
      if (!consent || !nativeReady) return;
      const sameScript =
        scripts.current === items &&
        scriptSnapshot.current.length === items.length &&
        scriptSnapshot.current.every(
          (part, i) =>
            part.text === items[i].text && part.pauseAfterMs === items[i].pauseAfterMs,
        );
      stop();
      if (!sameScript) {
        cache.current = [];
        resumeAt.current = 0;
      }
      const from = resumeAt.current;
      const id = `leonardo-${Date.now()}-${++serial}`;
      request.current = id;
      index.current = 0;
      scripts.current = items;
      scriptSnapshot.current = items.map((part) => ({ ...part }));
      abort.current = new AbortController();
      setState({
        status: 'preparing',
        currentSegmentIndex: 0,
        completed: cache.current.length,
        error: null,
        waiting: false,
      });
      void (async () => {
        let started = false;
        let balanceKnown = false;
        try {
          if (
            !items.length ||
            items.length > 120 ||
            items.some(
              (part) =>
                !part.text.trim() ||
                part.text.length > 800 ||
                !Number.isFinite(part.pauseAfterMs) ||
                part.pauseAfterMs < 0 ||
                part.pauseAfterMs > 60000,
            ) ||
            items.reduce((n, p) => n + p.text.length, 0) > 12000
          )
            throw new Error();
          if (cache.current.length < items.length) {
            let bytes = cache.current.reduce((total, blob) => total + blob.size, 0);
            while (cache.current.length < items.length) {
              const pending = items.slice(cache.current.length).map((p) => p.text);
              const results = await Promise.all(
                pending.slice(0, nextBatchSize(pending)).map((text) =>
                  synthesizeWhenFree(text, {
                    consent,
                    signal: abort.current!.signal,
                    charsToGenerate: charsToGenerate(pending),
                  }),
                ),
              );
              if (request.current !== id) return;
              bytes += results.reduce((total, { audio }) => total + audio.size, 0);
              if (bytes > 24 * 1024 * 1024) throw new Error();
              // Keep only validated responses. An explicit retry can request the
              // missing parts without generating the successful ones again.
              cache.current.push(...results.map(({ audio }) => audio));
              setState((p) => ({ ...p, completed: cache.current.length }));
              // Si hoy no alcanza para lo que falta, se avisa antes de empezar. Las frases
              // grabadas no informan el saldo: se espera a una que sí.
              const missing = charsToGenerate(
                items.slice(cache.current.length).map((p) => p.text),
              );
              if (
                results.some(
                  ({ remainingChars }) => (remainingChars ?? Infinity) < missing,
                )
              )
                throw limitReachedError();
              balanceKnown ||= results.some((r) => r.remainingChars !== undefined);
              if (started) {
                if (waiting.current !== null && !paused.current)
                  playBrowser(waiting.current);
              } else if (
                !native &&
                (balanceKnown || missing === 0) &&
                cache.current.length < items.length &&
                cache.current.length >= from + READY_TO_START
              ) {
                started = true;
                await startPrepared(id, from);
              }
            }
          }
          if (request.current !== id || started) return;
          setState((p) => ({ ...p, status: 'ready' }));
          await startPrepared(id, from);
        } catch (err) {
          if (request.current !== id) return;
          if (started) {
            prepareError.current =
              err instanceof LeonardoVoiceError && err.code === 'limit_reached'
                ? err.message
                : 'Se cortó la voz de Leonardo. Tocá «Reproducir» para seguir desde acá.';
            if (waiting.current !== null && !paused.current)
              playBrowser(waiting.current);
            return;
          }
          request.current = null;
          observation.current?.failed();
          release();
          const actionable =
            err instanceof LeonardoVoiceError &&
            ['auth_required', 'limit_reached', 'busy'].includes(err.code);
          setState((p) => ({
            ...p,
            status: 'error',
            error: actionable ? err.message : PREPARE_ERROR,
          }));
        }
      })();
    },
    [native, nativeReady, playBrowser, stop, startPrepared, release],
  );
  const pause = useCallback(() => {
    if (!request.current) return;
    paused.current = true;
    if (native) {
      void NativeVoice.pause().catch(() => {});
      return;
    }
    if (between.current) {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      remainingPause.current = Math.max(
        0,
        remainingPause.current - (Date.now() - pauseStarted.current),
      );
    } else audio.current?.pause();
    setState((p) => ({ ...p, status: 'paused' }));
  }, [native]);
  const resume = useCallback(() => {
    if (!request.current) return;
    paused.current = false;
    if (native) {
      void NativeVoice.resume().catch(() => {});
      return;
    }
    if (waiting.current !== null) {
      setState((p) => ({ ...p, status: 'playing' }));
      playBrowser(waiting.current);
    } else if (between.current) {
      pauseStarted.current = Date.now();
      const id = request.current;
      timer.current = setTimeout(() => {
        timer.current = null;
        if (request.current === id) next.current(index.current + 1);
      }, remainingPause.current);
      setState((p) => ({ ...p, status: 'playing' }));
    } else
      void audio.current
        ?.play()
        .catch(() => setState((p) => ({ ...p, status: 'needs-native-play' })));
  }, [native, playBrowser]);
  const mountAudio = useCallback((host: HTMLDivElement | null) => {
    if (host && audio.current && audio.current.parentElement !== host)
      host.append(audio.current);
  }, []);
  return { state, nativeReady, native, play, pause, resume, stop, mountAudio };
}
