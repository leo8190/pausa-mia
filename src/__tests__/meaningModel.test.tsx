import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useSession } from '../hooks/useSession';
import {
  createTokenizer,
  findDangerByMeaning,
  normalizeForMeaning,
  splitForMeaning,
  type Vocabulary,
} from '../lib/meaningModel';
import { fetchWithProgress, loadOnnxRuntime } from '../lib/piperEngine';

vi.mock('../lib/piperEngine', async (original) => ({
  ...(await original<typeof import('../lib/piperEngine')>()),
  loadOnnxRuntime: vi.fn(),
  fetchWithProgress: vi.fn(),
}));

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

/** Modelo de mentira: considera grave cualquier texto que tenga la pieza «pertenezco». */
const run = vi.fn((feeds: Record<string, unknown>) => {
  const { data } = feeds.input_ids as { data: BigInt64Array };
  return Promise.resolve({ score: { data: [data.includes(6n) ? 99 : -99] } });
});

function fakeModel() {
  vi.mocked(loadOnnxRuntime).mockResolvedValue({
    InferenceSession: { create: () => Promise.resolve({ run }) },
    Tensor: class {
      constructor(
        readonly type: string,
        readonly data: unknown,
      ) {}
    },
  } as never);
  vi.mocked(fetchWithProgress).mockImplementation(() =>
    Promise.resolve(
      new TextEncoder().encode(JSON.stringify(VOCABULARY)).buffer as ArrayBuffer,
    ),
  );
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllEnvs());

it('limpia el texto igual que al entrenar', () => {
  expect(normalizeForMeaning('  ¡NO quieroooo más, Peña! 😞\n')).toBe(
    'no quiero mas, peña!',
  );
  expect(normalizeForMeaning('man\u0303ana ma\u00adtar')).toBe('mañana matar');
});

it('elige las piezas más probables y agrupa lo desconocido', () => {
  const tokenize = createTokenizer(VOCABULARY);
  expect(tokenize('no pertenezco a')).toEqual([5, 6, 10]);
  expect(tokenize('zzz')).toEqual([4, 3]);
});

it('revisa cada oración y no corta los textos largos', () => {
  const tokenize = createTokenizer(VOCABULARY);
  expect(splitForMeaning('a a. no pertenezco a', tokenize)).toContainEqual([5, 6, 10]);
  const long = splitForMeaning(`${'a '.repeat(500)}pertenezco`, tokenize);
  expect(long.at(-1)).toContain(6);
  expect(splitForMeaning('   ', tokenize).flat()).toEqual([]);
});

it('sin configurar no descarga nada', async () => {
  fakeModel();
  expect(await findDangerByMeaning([PHRASE])).toBeNull();
  expect(fetchWithProgress).not.toHaveBeenCalled();
});

it('si el modelo no carga, no abre la ayuda ni rompe, y después puede reintentar', async () => {
  vi.stubEnv('VITE_MEANING_MODEL_URL', '/modelo');
  fakeModel();
  vi.mocked(fetchWithProgress).mockRejectedValueOnce(new Error('sin red'));
  expect(await findDangerByMeaning([PHRASE])).toBeNull();
  expect(await findDangerByMeaning(['a a', PHRASE])).toBe(PHRASE);
});

function write(text: string) {
  const { result } = renderHook(() => useSession());
  act(() => {
    result.current.updateConsent({ sessionProcessing: true });
    result.current.setStep('checkin');
    result.current.updateCheckIn({ recentSituation: text });
  });
  return result;
}

it('abre la ayuda al avanzar, no mientras escribe', async () => {
  vi.stubEnv('VITE_MEANING_MODEL_URL', '/modelo');
  fakeModel();
  const result = write(PHRASE);
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(result.current.session.step).toBe('checkin');
  act(() => result.current.setStep('summary'));
  await waitFor(() => expect(result.current.session.step).toBe('safety'));
  expect(result.current.session.safetyText).toBe(PHRASE);
});

it('una frase común sigue de largo', async () => {
  vi.stubEnv('VITE_MEANING_MODEL_URL', '/modelo');
  fakeModel();
  const result = write('no a');
  act(() => result.current.setStep('summary'));
  await waitFor(() => expect(run).toHaveBeenCalled());
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(result.current.session.step).toBe('summary');
});

it('si borra la sesión antes de la respuesta, no reaparece nada', async () => {
  vi.stubEnv('VITE_MEANING_MODEL_URL', '/modelo');
  fakeModel();
  const result = write(PHRASE);
  act(() => result.current.setStep('summary'));
  act(() => result.current.deleteSession());
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(result.current.session.step).toBe('deleted');
  expect(result.current.session.safetyText).toBe('');
});
