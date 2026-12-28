import { afterEach, expect, it, vi } from 'vitest';

const engine = vi.hoisted(() => ({ running: 0, most: 0, total: 0 }));

vi.mock('../lib/piperEngine', () => ({
  fetchWithProgress: (url: string) =>
    Promise.resolve(
      new TextEncoder().encode(url.includes('vocabulario') ? '[]' : 'modelo').buffer,
    ),
  loadOnnxRuntime: () =>
    Promise.resolve({ InferenceSession: { create: () => Promise.resolve({}) } }),
}));
vi.mock('../lib/meaningModel', async (original) => ({
  ...(await original<typeof import('../lib/meaningModel')>()),
  MEANING_FILES: { 'modelo.onnx.gz': '00', 'vocabulario.json': '00' },
  createScorer: () => async (text: string) => {
    engine.running += 1;
    engine.total += 1;
    engine.most = Math.max(engine.most, engine.running);
    await new Promise((resolve) => setTimeout(resolve, 2));
    engine.running -= 1;
    if (text === 'rompe') throw new Error('falló');
    return text === 'peligro' ? 9 : -9;
  },
}));

afterEach(() => vi.unstubAllGlobals());

it('las revisiones juntadas durante la descarga corren de a una y en orden', async () => {
  vi.stubGlobal('DecompressionStream', class {});
  vi.stubGlobal('crypto', {
    subtle: { digest: () => Promise.resolve(new Uint8Array(1).buffer) },
  });
  const answers: { id: number; found?: string | null; failed?: boolean }[] = [];
  vi.stubGlobal('postMessage', (answer: (typeof answers)[number]) =>
    answers.push(answer),
  );
  await import('../lib/meaningWorker');

  const texts = [[], ['peligro'], ['rompe'], ['a', 'b'], ['peligro'], ['a']];
  texts.forEach((list, id) =>
    self.onmessage?.(
      new MessageEvent('message', {
        data: { id, baseUrl: 'http://localhost/modelo', onlySaved: false, texts: list },
      }),
    ),
  );
  await vi.waitFor(() => expect(answers).toHaveLength(texts.length));

  expect(engine.most).toBe(1);
  expect(answers.map(({ id }) => id)).toEqual([0, 1, 2, 3, 4, 5]);
  expect(answers.map(({ found }) => found)).toEqual([
    null,
    'peligro',
    undefined,
    null,
    'peligro',
    null,
  ]);
  expect(answers[2].failed).toBe(true);

  // Otra pantalla con los mismos textos no los vuelve a calcular; uno nuevo, sí.
  const before = engine.total;
  for (const list of [['a'], ['a', 'peligro']]) {
    self.onmessage?.(
      new MessageEvent('message', { data: { id: 9, baseUrl: '', texts: list } }),
    );
  }
  await vi.waitFor(() => expect(answers).toHaveLength(texts.length + 2));
  expect(engine.total - before).toBe(1);
  expect(answers.at(-1)?.found).toBe('peligro');
});
