import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CRISIS_PHRASES,
  EVERYDAY_PHRASES,
} from '../../src/__tests__/fixtures/safetyPhrases.ts';
import { truncateForAi } from '../../src/lib/aiTransmissionPayload.ts';
import { createAiServerHandler } from '../core.mjs';
import { buildSafetyCopies, copyPath } from '../syncSafety.mjs';

const ORIGIN = 'http://localhost:5173';
const body = (personal, context = []) => ({
  payload: {
    operational: { duration: 5, voiceVariant: 'es-AR' },
    personal: [{ label: 'Estado percibido', value: 'Cansado' }, ...personal],
    context,
  },
});
const situation = (value) => body([{ label: 'Situación reciente', value }]);

it('la copia del servidor es igual al detector de la app', () => {
  for (const [name, code] of buildSafetyCopies()) {
    expect(readFileSync(copyPath(name), 'utf8'), 'correr npm run sync:safety').toBe(
      code,
    );
  }
});

describe('detección de crisis en el servidor', () => {
  const generateScript = vi.fn(async () => ({ title: 'ok' }));
  const callProvider = vi.fn();
  const limiter = { allow: vi.fn(() => true) };
  const servers = [
    createServer(createAiServerHandler({ generateScript, limiter })),
    createServer(createAiServerHandler({ apiKey: 'prueba', callProvider })),
  ];

  const post = async (server, data) => {
    const res = await fetch(
      `http://127.0.0.1:${server.address().port}/api/generate-script`,
      {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      },
    );
    return [res.status, (await res.json()).error];
  };

  beforeAll(() =>
    Promise.all(
      servers.map(
        (server) => new Promise((done) => server.listen(0, '127.0.0.1', done)),
      ),
    ),
  );
  afterAll(() => servers.forEach((server) => server.close()));
  beforeEach(() => {
    vi.clearAllMocks();
    limiter.allow.mockReturnValue(true);
  });

  it('todas las frases de crisis abren la ayuda sin llamar a la IA', async () => {
    const missed = [];
    for (const phrase of CRISIS_PHRASES) {
      const [status, error] = await post(servers[0], situation(phrase));
      if (status !== 409 || error !== 'SAFETY_PAUSE') missed.push(phrase);
    }
    expect(missed).toEqual([]);
    expect(generateScript).not.toHaveBeenCalled();
    expect(limiter.allow).not.toHaveBeenCalled();
  });

  it('ninguna frase común frena el guion', async () => {
    const wrong = [];
    for (const phrase of EVERYDAY_PHRASES) {
      const [status] = await post(servers[0], situation(phrase));
      if (status !== 200) wrong.push(phrase);
    }
    expect(wrong).toEqual([]);
    expect(generateScript).toHaveBeenCalledTimes(EVERYDAY_PHRASES.length);
  });

  it.each([
    ['nombre', body([{ label: 'Nombre', value: 'me quiero matar' }])],
    ['temas a evitar', body([{ label: 'Temas a evitar', value: 'me quiero matar' }])],
    ['guion invisible', situation('me quiero ma\u00adtar')],
    ['marca de dirección', situation('me quiero ma\u202etar')],
    ['etiqueta desconocida', body([{ label: 'Otra', value: 'me quiero matar' }])],
    ['contexto', body([], [{ label: 'Diario', value: 'me quiero matar' }])],
    ['título del contexto', body([], [{ label: 'me quiero matar', value: 'Notas' }])],
  ])('revisa también: %s', async (_name, data) => {
    expect(await post(servers[0], data)).toEqual([409, 'SAFETY_PAUSE']);
    expect(generateScript).not.toHaveBeenCalled();
  });

  it('una nota larga y común pasa aunque el recorte caiga en mal lugar', async () => {
    const note = `${'hoy tuve un día largo en la oficina '.repeat(6).slice(0, 183)}. no quiero estar tan pendiente del celular`;
    expect((await post(servers[0], situation(note.slice(0, 200))))[0]).toBe(409);
    expect((await post(servers[0], situation(truncateForAi(note))))[0]).toBe(200);
  });

  it('la ayuda llega aunque la persona haya agotado sus pedidos', async () => {
    limiter.allow.mockReturnValue(false);
    expect(await post(servers[0], situation('me quiero matar'))).toEqual([
      409,
      'SAFETY_PAUSE',
    ]);
  });

  it('también cubre al proveedor anterior', async () => {
    expect(await post(servers[1], situation('me quiero matar'))).toEqual([
      409,
      'SAFETY_PAUSE',
    ]);
    expect(callProvider).not.toHaveBeenCalled();
  });
});
