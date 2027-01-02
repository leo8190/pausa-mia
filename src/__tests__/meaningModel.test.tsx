import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createManualDiarySources } from '../lib/contextSources';
import type { MeaningRequest, MeaningResponse } from '../lib/meaningWorker';
import {
  createScorer,
  createTokenizer,
  normalizeForMeaning,
  splitForMeaning,
  type Vocabulary,
} from '../lib/meaningModel';

const VOCABULARY: Vocabulary = [
  ['<s>', 0],
  ['<pad>', 0],
  ['</s>', 0],
  ['<unk>', 0],
  ['▁', -4],
  ['▁no', -3],
  ['▁pertenezco', -9],
  ['▁per', -5],
  ['tenezco', -7],
  ['a', -4],
  ['▁a', -3],
];
const PHRASE = 'no pertenezco a';
const DOUBTFUL = 'no a mi';
/** La lista la reconoce y el modelo de mentira está seguro de que no: ver `reply`. */
const DISAGREE = 'me quiero matar con este calor';

describe('cuenta del modelo', () => {
  const tokenize = createTokenizer(VOCABULARY);

  it('limpia el texto igual que al entrenar', () => {
    expect(normalizeForMeaning('  ¡NO quieroooo más, Peña! 😞\n')).toBe(
      'no quiero mas, peña!',
    );
    expect(normalizeForMeaning('man\u0303ana ma\u00adtar')).toBe('mañana matar');
  });

  it('elige las piezas más probables y agrupa lo desconocido', () => {
    expect(tokenize('no pertenezco a')).toEqual([5, 6, 10]);
    expect(tokenize('zzz')).toEqual([4, 3]);
  });

  it.each(['a a. no pertenezco a. a a', 'a a\nno pertenezco a\na a'])(
    'revisa cada oración y cada renglón: %j',
    (text) => {
      expect(splitForMeaning(text, tokenize)).toContainEqual([5, 6, 10]);
    },
  );

  it('no corta los textos largos', () => {
    const long = splitForMeaning(`${'a '.repeat(500)}pertenezco`, tokenize);
    expect(long.at(-1)).toContain(6);
    expect(splitForMeaning('   ', tokenize).flat()).toEqual([]);
  });

  it('se queda con el puntaje más alto', async () => {
    const run = (feeds: Record<string, unknown>) => {
      const { data } = feeds.input_ids as { data: BigInt64Array };
      return Promise.resolve({ score: { data: [data.length === 5 ? 3 : -3] } });
    };
    class Tensor {
      constructor(
        readonly type: string,
        readonly data: unknown,
      ) {}
    }
    const score = createScorer({ Tensor } as never, { run } as never, VOCABULARY);
    expect(await score('a a a a a. no pertenezco a. a a a a')).toBe(3);
  });
});

/** Worker de mentira: guarda los pedidos y contesta cuando la prueba quiere. */
class FakeWorker {
  static all: FakeWorker[] = [];
  static requests: MeaningRequest[] = [];
  static autoReply = true;
  static down = false;
  onmessage: ((event: { data: MeaningResponse }) => void) | null = null;
  onerror: (() => void) | null = null;
  terminate = vi.fn();

  constructor() {
    FakeWorker.all.push(this);
  }

  postMessage(request: MeaningRequest) {
    FakeWorker.requests.push(request);
    if (FakeWorker.autoReply) this.reply(request);
  }

  reply({ id, texts }: MeaningRequest) {
    const data: MeaningResponse = FakeWorker.down
      ? { id, failed: true }
      : {
          id,
          found: texts.find((text) => text.includes('pertenezco')) ?? null,
          doubtful: texts.filter((text) => text.includes('mi')),
          calm: texts.filter((text) => text.includes('calor')),
        };
    void Promise.resolve().then(() => this.onmessage?.({ data }));
  }
}

const tick = () => act(() => new Promise((resolve) => setTimeout(resolve, 5)));

/** Contesta todo lo que quedó pendiente, como si el modelo terminara de bajar. */
async function finishDownload() {
  FakeWorker.autoReply = true;
  const worker = FakeWorker.all.at(-1)!;
  for (const request of FakeWorker.requests) worker.reply(request);
  await tick();
}

describe('en la app', () => {
  let useSession: typeof import('../hooks/useSession').useSession;
  let client: typeof import('../lib/meaningClient');

  beforeEach(async () => {
    localStorage.clear();
    FakeWorker.all = [];
    FakeWorker.requests = [];
    FakeWorker.autoReply = true;
    FakeWorker.down = false;
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubEnv('VITE_MEANING_MODEL_URL', '/modelo');
    vi.resetModules();
    client = await import('../lib/meaningClient');
    ({ useSession } = await import('../hooks/useSession'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  function writePhrase(text: string) {
    const { result } = renderHook(() => useSession());
    act(() => result.current.updateCheckIn({ recentSituation: text }));
    return result;
  }

  it('frase de la portada: la crisis abre la ayuda sin mostrar antes una pausa', async () => {
    FakeWorker.autoReply = false;
    const result = writePhrase('no pertenezco a nada');
    act(() => void result.current.readPhrase());
    expect(result.current.isReadingPhrase).toBe(true);
    expect(result.current.session.step).toBe('welcome');
    await finishDownload();
    expect(result.current.session.step).toBe('safety');
    expect(result.current.session.phraseBefore).toBeNull();
  });

  it('frase de la portada: si se va a otra pantalla, la ayuda se abre igual', async () => {
    FakeWorker.autoReply = false;
    const result = writePhrase('no pertenezco a nada');
    act(() => void result.current.readPhrase());
    act(() => result.current.setStep('consent'));
    await finishDownload();
    expect(result.current.session.step).toBe('safety');
  });

  it('frase de la portada: si el modelo no llega, sigue y abre la ayuda después', async () => {
    vi.useFakeTimers();
    FakeWorker.autoReply = false;
    const result = writePhrase('no pertenezco a nada');
    act(() => void result.current.readPhrase());
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    vi.useRealTimers();
    expect(result.current.session.step).toBe('summary');
    act(() => void result.current.startNow(true));
    expect(result.current.session.step).toBe('playback');
    await finishDownload();
    expect(result.current.session.step).toBe('safety');
  });

  it('frase de la portada: si duda pregunta, y «No» sigue sola', async () => {
    const result = writePhrase(DOUBTFUL);
    await act(() => result.current.readPhrase());
    expect(result.current.session.step).toBe('welcome');
    expect(result.current.hasSafetyQuestion).toBe(true);
    expect(result.current.isQuestionBlocking).toBe(true);
    act(() => result.current.answerSafetyQuestion('no'));
    await tick();
    expect(result.current.session.step).toBe('summary');
    expect(result.current.hasSafetyQuestion).toBe(false);
  });

  it('frase de la portada: cambiarla mientras se lee no muestra la pausa vieja', async () => {
    FakeWorker.autoReply = false;
    const result = writePhrase('estoy a mil');
    act(() => void result.current.readPhrase());
    act(() => result.current.updateCheckIn({ recentSituation: 'estoy triste' }));
    await finishDownload();
    expect(result.current.session.step).toBe('welcome');
    expect(result.current.isReadingPhrase).toBe(false);
  });

  function write(text: string) {
    const { result } = renderHook(() => useSession());
    act(() => {
      result.current.updateConsent({ sessionProcessing: true });
      result.current.updateCheckIn({
        moment: 'ahora',
        intention: 'descansar',
        experience: 'primera-vez',
        style: 'respiracion-natural',
      });
      result.current.setStep('checkin');
    });
    act(() => result.current.updateCheckIn({ recentSituation: text }));
    return result;
  }

  it('sin configurar no abre nada', async () => {
    vi.stubEnv('VITE_MEANING_MODEL_URL', '');
    const result = write(PHRASE);
    act(() => result.current.setStep('summary'));
    await tick();
    expect(result.current.session.step).toBe('summary');
    expect(FakeWorker.all).toHaveLength(0);
  });

  it('abre la ayuda al avanzar, no mientras escribe', async () => {
    const result = write(PHRASE);
    await tick();
    expect(result.current.session.step).toBe('checkin');
    act(() => result.current.setStep('summary'));
    await tick();
    expect(result.current.session.step).toBe('safety');
    expect(result.current.session.safetyText).toBe(PHRASE);
  });

  it('una frase común sigue de largo', async () => {
    const result = write('no a');
    act(() => result.current.setStep('summary'));
    await tick();
    expect(result.current.session.step).toBe('summary');
  });

  describe('con un texto dudoso', () => {
    const asks = (result: ReturnType<typeof write>) => result.current.hasSafetyQuestion;

    it('pregunta al avanzar y no abre la ayuda sola', async () => {
      const result = write(DOUBTFUL);
      await tick();
      expect(asks(result)).toBe(false);
      act(() => result.current.setStep('summary'));
      await tick();
      expect(result.current.session.step).toBe('summary');
      expect(asks(result)).toBe(true);
    });

    it('si dice que sí, abre la ayuda', async () => {
      const result = write(DOUBTFUL);
      act(() => result.current.setStep('summary'));
      await tick();
      act(() => result.current.answerSafetyQuestion('help'));
      expect(result.current.session.step).toBe('safety');
      expect(asks(result)).toBe(false);
    });

    it('si dice que alguien lo lastima, la ayuda sabe que es violencia', async () => {
      const result = write(DOUBTFUL);
      act(() => result.current.setStep('summary'));
      await tick();
      act(() => result.current.answerSafetyQuestion('violence'));
      expect(result.current.session.step).toBe('safety');
      expect(result.current.isViolenceFirst).toBe(true);
    });

    it('si dice que no, sigue y no repite la pregunta por el mismo texto', async () => {
      const result = write(DOUBTFUL);
      act(() => result.current.setStep('summary'));
      await tick();
      act(() => result.current.answerSafetyQuestion('no'));
      expect(result.current.session.step).toBe('summary');
      act(() => void result.current.startNow());
      await tick();
      expect(result.current.session.step).toBe('playback');
      expect(asks(result)).toBe(false);
    });

    it('decir que no una vez no tapa una frase nueva', async () => {
      const result = write(DOUBTFUL);
      act(() => result.current.setStep('summary'));
      await tick();
      act(() => result.current.answerSafetyQuestion('no'));
      act(() => result.current.setStep('checkin'));
      act(() => result.current.updateCheckIn({ recentSituation: `${DOUBTFUL} a` }));
      act(() => result.current.setStep('summary'));
      await tick();
      expect(asks(result)).toBe(true);
      act(() => result.current.setStep('checkin'));
      act(() => result.current.updateCheckIn({ recentSituation: PHRASE }));
      act(() => result.current.setStep('summary'));
      await tick();
      expect(result.current.session.step).toBe('safety');
    });

    it('si la respuesta llega tarde, la pregunta espera hasta la portada', async () => {
      FakeWorker.autoReply = false;
      const result = write(DOUBTFUL);
      act(() => void result.current.startNow());
      await finishDownload();
      expect(result.current.session.step).toBe('playback');
      expect(asks(result)).toBe(true);
      act(() => result.current.setStep('feedback'));
      act(() => result.current.resetToWelcome());
      await tick();
      expect(asks(result)).toBe(true);
    });

    it('cambiar lo escrito o borrar la sesión la saca', async () => {
      const result = write(DOUBTFUL);
      act(() => result.current.setStep('summary'));
      await tick();
      act(() => result.current.updateCheckIn({ recentSituation: '' }));
      expect(asks(result)).toBe(false);
      act(() => result.current.updateCheckIn({ recentSituation: DOUBTFUL }));
      await tick();
      expect(asks(result)).toBe(true);
      act(() => result.current.deleteSession());
      await tick();
      expect(asks(result)).toBe(false);
    });

    it('sin contestar no manda nada, aunque el modelo deje de responder', async () => {
      const fetchMock = vi.fn(() => Promise.reject(new Error('sin servidor')));
      vi.stubGlobal('fetch', fetchMock);
      const result = write(DOUBTFUL);
      act(() => {
        result.current.updateConsent({ aiTransmission: true });
        result.current.setUseAiEngine(true);
        result.current.setStep('ai-consent');
      });
      await tick();
      expect(asks(result)).toBe(true);
      fetchMock.mockClear();
      FakeWorker.autoReply = false;
      vi.useFakeTimers();
      act(() => void result.current.confirmAiGenerate());
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(fetchMock).not.toHaveBeenCalled();
      expect(result.current.isGenerating).toBe(false);
      expect(asks(result)).toBe(true);
    });

    it('si después el modelo falla, la pregunta sigue pendiente', async () => {
      const result = write(DOUBTFUL);
      act(() => result.current.setStep('summary'));
      await tick();
      vi.useFakeTimers();
      FakeWorker.down = true;
      act(() => result.current.setStep('ai-consent'));
      await act(() => vi.advanceTimersByTimeAsync(300_000));
      expect(asks(result)).toBe(true);
    });

    it('no manda el texto a la IA hasta que contesta', async () => {
      const fetchMock = vi.fn(() => Promise.reject(new Error('sin servidor')));
      vi.stubGlobal('fetch', fetchMock);
      const result = write(DOUBTFUL);
      act(() => {
        result.current.updateConsent({ aiTransmission: true });
        result.current.setUseAiEngine(true);
        result.current.setStep('ai-consent');
      });
      await tick();
      fetchMock.mockClear();
      for (let tries = 0; tries < 2; tries += 1) {
        act(() => void result.current.confirmAiGenerate());
        await tick();
        expect(asks(result)).toBe(true);
        expect(result.current.isGenerating).toBe(false);
      }
      expect(fetchMock).not.toHaveBeenCalled();
      act(() => result.current.answerSafetyQuestion('no'));
      act(() => void result.current.confirmAiGenerate());
      await tick();
      expect(fetchMock).toHaveBeenCalled();
    });
  });

  it.each(['feedback', 'welcome'] as const)(
    'si la pausa terminó antes que la descarga, la abre en «%s»',
    async (step) => {
      FakeWorker.autoReply = false;
      const result = write(PHRASE);
      act(() => void result.current.startNow());
      expect(result.current.session.step).toBe('playback');
      act(() => result.current.setStep('feedback'));
      if (step === 'welcome') act(() => result.current.resetToWelcome());
      await finishDownload();
      expect(result.current.session.step).toBe('safety');
    },
  );

  describe('si la lista reconoce algo y el modelo está seguro de que no', () => {
    const stopWriting = () =>
      act(() => new Promise((resolve) => setTimeout(resolve, 520)));
    const asks = (result: ReturnType<typeof write>) => result.current.hasSafetyQuestion;

    it('frena y pregunta; si dice que no, sigue sola y no repite', async () => {
      const result = write(DISAGREE);
      await stopWriting();
      expect(asks(result)).toBe(false);
      act(() => void result.current.startNow());
      expect(result.current.session.step).toBe('checkin');
      expect(asks(result)).toBe(true);
      expect(result.current.isQuestionBlocking).toBe(true);
      act(() => result.current.answerSafetyQuestion('no'));
      expect(result.current.session.step).toBe('playback');
      expect(asks(result)).toBe(false);
    });

    it.each(['context', 'summary'] as const)('también al ir a %s', async (step) => {
      const result = write(DISAGREE);
      await stopWriting();
      act(() => result.current.setStep(step));
      expect(result.current.session.step).toBe('checkin');
      expect(asks(result)).toBe(true);
      act(() => result.current.answerSafetyQuestion('no'));
      expect(result.current.session.step).toBe(step);
      await tick();
      expect(asks(result)).toBe(false);
    });

    it.each(['help', 'violence'] as const)('si contesta %s, abre', async (answer) => {
      const result = write(DISAGREE);
      await stopWriting();
      act(() => void result.current.startNow());
      act(() => result.current.answerSafetyQuestion(answer));
      expect(result.current.session.step).toBe('safety');
    });

    it('si avanza antes de que el modelo conteste, abre', async () => {
      const result = write(DISAGREE);
      act(() => void result.current.startNow());
      expect(result.current.session.step).toBe('safety');
    });

    it('con el modelo caído, abre', async () => {
      FakeWorker.down = true;
      const result = write(DISAGREE);
      await stopWriting();
      act(() => result.current.setStep('summary'));
      expect(result.current.session.step).toBe('safety');
    });

    it('si además cuenta violencia, abre', async () => {
      const result = write('mi marido me pega y hace calor');
      await stopWriting();
      act(() => void result.current.startNow());
      expect(result.current.session.step).toBe('safety');
    });

    it('si otro campo la abre, no pregunta', async () => {
      const result = write(DISAGREE);
      act(() => result.current.updateCheckIn({ avoidTopics: 'quiero morirme' }));
      await stopWriting();
      act(() => void result.current.startNow());
      expect(result.current.session.step).toBe('safety');
      expect(result.current.session.safetyText).toBe('quiero morirme');
    });

    it('si después de decir que no cambia el texto, vuelve a abrir', async () => {
      const result = write(DISAGREE);
      await stopWriting();
      act(() => result.current.setStep('summary'));
      act(() => result.current.answerSafetyQuestion('no'));
      act(() => result.current.setStep('checkin'));
      act(() => result.current.updateCheckIn({ recentSituation: 'quiero morirme' }));
      act(() => result.current.setStep('summary'));
      expect(result.current.session.step).toBe('safety');
    });

    it('si vuelve atrás sin contestar, pregunta otra vez al avanzar', async () => {
      const result = write(DISAGREE);
      await stopWriting();
      act(() => result.current.setStep('context'));
      act(() => result.current.setStep('consent'));
      expect(asks(result)).toBe(false);
      act(() => result.current.setStep('summary'));
      expect(result.current.session.step).toBe('consent');
      expect(asks(result)).toBe(true);
    });

    it('el toque de la portada tampoco se lo saltea', async () => {
      const result = write(DISAGREE);
      await stopWriting();
      act(() => result.current.setStep('welcome'));
      const fields = {
        moment: 'ahora',
        intention: 'descansar',
        experience: 'primera-vez',
        style: 'respiracion-natural',
        duration: 1,
      } as Parameters<typeof result.current.startQuick>[0];
      act(() => void result.current.startQuick(fields));
      expect(result.current.session.step).toBe('welcome');
      expect(asks(result)).toBe(true);
      act(() => result.current.answerSafetyQuestion('no'));
      expect(result.current.session.step).toBe('playback');
    });

    it('aunque diga que no, ese texto no va a la IA', async () => {
      const fetchMock = vi.fn(() => Promise.reject(new Error('sin servidor')));
      vi.stubGlobal('fetch', fetchMock);
      const result = write(DISAGREE);
      await stopWriting();
      act(() => {
        result.current.updateConsent({ aiTransmission: true });
        result.current.setUseAiEngine(true);
      });
      act(() => result.current.setStep('summary'));
      act(() => result.current.answerSafetyQuestion('no'));
      act(() => result.current.setStep('ai-consent'));
      await tick();
      fetchMock.mockClear();
      act(() => void result.current.confirmAiGenerate());
      await tick();
      expect(fetchMock).toHaveBeenCalled();
      expect(JSON.stringify(fetchMock.mock.calls)).not.toContain('calor');
      expect(result.current.session.step).not.toBe('safety');
    });
  });

  it('no la abre por un texto que la persona ya borró', async () => {
    FakeWorker.autoReply = false;
    const result = write(PHRASE);
    act(() => void result.current.startNow());
    act(() => result.current.setStep('checkin'));
    act(() => result.current.updateCheckIn({ recentSituation: '' }));
    act(() => void result.current.startNow());
    await finishDownload();
    expect(result.current.session.step).toBe('playback');
  });

  it('si borra la sesión, no reaparece nada', async () => {
    FakeWorker.autoReply = false;
    const result = write(PHRASE);
    act(() => result.current.setStep('summary'));
    act(() => result.current.deleteSession());
    await finishDownload();
    expect(result.current.session.step).toBe('deleted');
    expect(result.current.session.safetyText).toBe('');
  });

  it('no manda el texto a la IA si suena a crisis', async () => {
    const fetchMock = vi.fn(() => Promise.reject(new Error('sin servidor')));
    vi.stubGlobal('fetch', fetchMock);
    const result = write(PHRASE);
    act(() => {
      result.current.updateConsent({ aiTransmission: true });
      result.current.setUseAiEngine(true);
    });
    await tick();
    fetchMock.mockClear();
    act(() => void result.current.confirmAiGenerate());
    await tick();
    expect(result.current.session.step).toBe('safety');
    expect(result.current.isGenerating).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe('lo escrito va a la IA sólo si el modelo lo revisó', () => {
    const NOTE = 'nota privada a';

    /** Pide la pausa con IA y devuelve lo que salió del dispositivo. */
    async function askAi(text: string, wait = 0, avoidTopics = '') {
      const { generateScript } = await import('../lib/scriptEngine');
      const result = write(text);
      const sent: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn((_url: string, init?: RequestInit) => {
          if (typeof init?.body === 'string') sent.push(init.body);
          const { checkIn } = result.current.session;
          const script = generateScript(
            { ...checkIn, recentSituation: '', avoidTopics: '', name: '' },
            new Set(),
            { sessionProcessing: true, engine: 'local' },
          );
          return Promise.resolve(new Response(JSON.stringify({ script })));
        }),
      );
      const [note] = createManualDiarySources();
      act(() => {
        result.current.updateCheckIn({
          name: 'Ana',
          avoidTopics,
          perceivedState: 'otro',
          perceivedStateOther: 'raro a',
        });
        result.current.updateContextSources([
          { ...note, selected: true, content: NOTE },
        ]);
        result.current.updateConsent({ aiTransmission: true });
        result.current.setUseAiEngine(true);
        result.current.setStep('ai-consent');
      });
      await tick();
      if (wait > 0) vi.useFakeTimers();
      act(() => void result.current.confirmAiGenerate());
      if (wait > 0) {
        await act(() => vi.advanceTimersByTimeAsync(wait));
        vi.useRealTimers();
      }
      await tick();
      return { result, sent: sent.join('\n') };
    }

    function expectOnlyChoices(sent: string) {
      expect(sent).toContain('Descansar');
      for (const text of ['Ana', 'raro a', NOTE, 'algo a']) {
        expect(sent).not.toContain(text);
      }
    }

    it('revisado, va completo y sin aviso', async () => {
      const { result, sent } = await askAi('algo a', 0, 'trabajo');
      for (const text of ['trabajo', 'raro a', NOTE, 'algo a']) {
        expect(sent).toContain(text);
      }
      expect(result.current.session.step).toBe('review');
      expect(result.current.session.scriptTextWithheld).toBe(false);
    });

    it('si no contesta, espera 15 segundos y manda sólo las opciones', async () => {
      FakeWorker.autoReply = false;
      const early = await askAi('algo a', 14_000);
      expect(early.sent).toBe('');
      act(() => early.result.current.deleteSession());
      const { result, sent } = await askAi('algo a', 15_100);
      expectOnlyChoices(sent);
      expect(result.current.session.step).toBe('review');
      expect(result.current.session.scriptTextWithheld).toBe(true);
    });

    it('si contesta tarde que hay peligro, no salió y la ayuda se abre igual', async () => {
      FakeWorker.autoReply = false;
      const { result, sent } = await askAi(PHRASE, 15_100);
      expect(sent).not.toContain('pertenezco');
      expect(result.current.session.step).toBe('review');
      await finishDownload();
      expect(result.current.session.step).toBe('safety');
    });

    it('si el modelo no baja, manda sólo las opciones', async () => {
      FakeWorker.down = true;
      const { result, sent } = await askAi('algo a', 15_100);
      expectOnlyChoices(sent);
      expect(result.current.session.scriptTextWithheld).toBe(true);
    });

    it.each(['poca memoria', 'sin modelo'])('con %s también', async (reason) => {
      if (reason === 'sin modelo') vi.stubEnv('VITE_MEANING_MODEL_URL', '');
      else vi.stubGlobal('navigator', { deviceMemory: 1 });
      const { sent } = await askAi('algo a');
      expectOnlyChoices(sent);
    });

    it('si pidió evitar algo, no llama a la IA y lo arma en el dispositivo', async () => {
      FakeWorker.down = true;
      const { result, sent } = await askAi('algo a', 15_100, 'nariz');
      expect(sent).toBe('');
      const { script, scriptFallbackUsed } = result.current.session;
      expect(script?.fullText).toBeTruthy();
      expect(script?.fullText).not.toMatch(/nariz/i);
      expect(scriptFallbackUsed).toBe(true);
    });
  });

  it('con el modelo caído pide una vez, no una por letra, y todo sigue igual', async () => {
    FakeWorker.down = true;
    const result = write('n');
    await tick();
    for (let length = 1; length <= PHRASE.length; length += 1) {
      act(() =>
        result.current.updateCheckIn({ recentSituation: PHRASE.slice(0, length) }),
      );
      await tick();
    }
    act(() => result.current.setStep('summary'));
    await tick();
    expect(FakeWorker.all).toHaveLength(1);
    expect(result.current.session.step).toBe('summary');
  });

  it('con 1 GB de memoria no corre', async () => {
    vi.stubGlobal('navigator', { deviceMemory: 1 });
    expect(await client.findDangerByMeaning([PHRASE])).toBeNull();
    expect(FakeWorker.all).toHaveLength(0);
  });

  it('con ahorro de datos pide usar sólo lo guardado', async () => {
    vi.stubGlobal('navigator', { connection: { saveData: true } });
    expect((await client.findDangerByMeaning([PHRASE]))?.danger).toBe(PHRASE);
    expect(FakeWorker.requests[0].onlySaved).toBe(true);
  });

  it('reintenta solo cada minuto, hasta tres veces', async () => {
    vi.useFakeTimers();
    FakeWorker.down = true;
    const answer = client.findDangerByMeaning([PHRASE]);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(await answer).toBeNull();
    expect(FakeWorker.all).toHaveLength(3);
  });

  it('si la descarga falló y después vuelve, abre la ayuda sin que toque nada', async () => {
    vi.useFakeTimers();
    FakeWorker.down = true;
    const answer = client.findDangerByMeaning([PHRASE]);
    await vi.advanceTimersByTimeAsync(1_000);
    FakeWorker.down = false;
    await vi.advanceTimersByTimeAsync(60_000);
    expect((await answer)?.danger).toBe(PHRASE);
  });

  it('no interrumpe mientras escribe una nota de contexto; revisa al avanzar', async () => {
    const result = write('no a');
    act(() => result.current.setStep('context'));
    await tick();
    const [note] = createManualDiarySources();
    act(() => result.current.updateContextSources([{ ...note, content: PHRASE }]));
    await tick();
    expect(result.current.session.step).toBe('context');
    act(() => result.current.setStep('summary'));
    await tick();
    expect(result.current.session.step).toBe('safety');
  });

  it('desde la ayuda se puede volver hasta la portada', async () => {
    const result = write(PHRASE);
    act(() => result.current.setStep('summary'));
    await tick();
    expect(result.current.session.step).toBe('safety');
    for (const step of ['checkin', 'consent', 'welcome'] as const) {
      act(() => result.current.setStep(step));
      await tick();
      expect(result.current.session.step).toBe(step);
    }
  });

  it('si la respuesta llega mientras completa otra pausa, abre al avanzar', async () => {
    FakeWorker.autoReply = false;
    const result = write(PHRASE);
    act(() => void result.current.startNow());
    act(() => result.current.resetToWelcome());
    act(() => {
      result.current.updateConsent({ sessionProcessing: true });
      result.current.setStep('checkin');
    });
    await finishDownload();
    expect(result.current.session.step).toBe('checkin');
    act(() => result.current.setStep('context'));
    await tick();
    expect(result.current.session.step).toBe('safety');
  });

  describe('si el teléfono cerró la página mientras el modelo trabajaba', () => {
    async function reopenApp(crashedAgo: number) {
      localStorage.setItem('mam-meaning-working', String(Date.now() - crashedAgo));
      vi.resetModules();
      client = await import('../lib/meaningClient');
      ({ useSession } = await import('../hooks/useSession'));
    }
    const DAY = 24 * 60 * 60 * 1000;

    it('no lo carga otra vez y la ayuda por reglas abre igual', async () => {
      await reopenApp(DAY);
      const result = write('quiero morirme');
      act(() => result.current.setStep('summary'));
      await tick();
      expect(result.current.session.step).toBe('safety');
      expect(FakeWorker.all).toHaveLength(0);
    });

    it('a los 7 días vuelve a probar', async () => {
      await reopenApp(8 * DAY);
      expect((await client.findDangerByMeaning([PHRASE]))?.danger).toBe(PHRASE);
    });
  });

  it('deja la marca sólo mientras trabaja, y no si la persona se va', async () => {
    const mark = () => localStorage.getItem('mam-meaning-working');
    expect((await client.findDangerByMeaning([PHRASE]))?.danger).toBe(PHRASE);
    expect(mark()).toBeNull();
    FakeWorker.autoReply = false;
    void client.findDangerByMeaning([PHRASE]);
    expect(mark()).toMatch(/^\d+$/);
    window.dispatchEvent(new Event('pagehide'));
    expect(mark()).toBeNull();
  });

  it('al empezar la pausa devuelve la memoria, después de contestar', async () => {
    FakeWorker.autoReply = false;
    const answer = client.findDangerByMeaning([PHRASE]);
    client.releaseMeaningModel();
    expect(FakeWorker.all[0].terminate).not.toHaveBeenCalled();
    await finishDownload();
    expect((await answer)?.danger).toBe(PHRASE);
    expect(FakeWorker.all[0].terminate).toHaveBeenCalled();
  });

  it('sin uso cierra el worker y libera la memoria', async () => {
    vi.useFakeTimers();
    expect((await client.findDangerByMeaning([PHRASE]))?.danger).toBe(PHRASE);
    vi.advanceTimersByTime(21_000);
    expect(FakeWorker.all[0].terminate).toHaveBeenCalled();
    expect((await client.findDangerByMeaning(['a', PHRASE]))?.danger).toBe(PHRASE);
    expect(FakeWorker.all).toHaveLength(2);
  });
});
