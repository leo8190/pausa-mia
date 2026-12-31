import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppHandler } from '../accountServer.mjs';
import {
  buildPackService,
  createMercadoPago,
  createPackService,
  resolvePackOptions,
} from '../packs.mjs';
import { createAccountStore } from '../store/createStore.mjs';

const WEB = 'https://leo8190.github.io';
const IPHONE = 'capacitor://localhost';
const RETURN_URL = `${WEB}/pausa-mia/`;
const SECRET = 'x'.repeat(40);
const PRICE = 4900;
const DAY = 86_400_000;
const PAID = [{ id: '1', state: 'ok' }];

let dir;
let clock;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pausa-packs-'));
  clock = 1_800_000_000_000;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function makeService(payments = {}, options = {}) {
  return createPackService({
    priceArs: PRICE,
    returnUrls: [RETURN_URL],
    ledgerPath: join(dir, 'packs.json'),
    now: () => clock,
    payments: {
      createCheckout: vi.fn(async () => 'https://www.mercadopago.com.ar/checkout/x'),
      findPayments: vi.fn(async () => PAID),
      ...payments,
    },
    ...options,
  });
}

describe('configuración', () => {
  const env = {
    MERCADOPAGO_ACCESS_TOKEN: 'token',
    PACK_PRICE_ARS: '4900',
    PACK_RETURN_URLS: RETURN_URL,
    PACK_LEDGER_PATH: '/data/packs.json',
  };
  it('queda apagado si falta cualquier variable o el precio no es válido', () => {
    expect(resolvePackOptions(env)).toMatchObject({ priceArs: 4900 });
    for (const key of Object.keys(env))
      expect(resolvePackOptions({ ...env, [key]: '' })).toBeNull();
    for (const price of ['0', '-5', '49.5', 'gratis', '1000000'])
      expect(resolvePackOptions({ ...env, PACK_PRICE_ARS: price })).toBeNull();
    expect(
      resolvePackOptions({ ...env, PACK_RETURN_URLS: 'capacitor://localhost' }),
    ).toBeNull();
  });
  it('con el registro dañado se apaga y no lo pisa', () => {
    const path = join(dir, 'roto.json');
    writeFileSync(path, '{');
    const logger = { error: vi.fn() };
    expect(buildPackService({ ...env, PACK_LEDGER_PATH: path }, logger)).toBeNull();
    expect(readFileSync(path, 'utf-8')).toBe('{');
  });
});

describe('Mercado Pago', () => {
  const order = { orderId: 'orden-1', priceArs: PRICE };
  const payment = {
    id: 123,
    external_reference: 'orden-1',
    status: 'approved',
    currency_id: 'ARS',
    transaction_amount: PRICE,
    transaction_amount_refunded: 0,
  };
  const statesOf = async (results) =>
    (
      await createMercadoPago('t', async () => Response.json({ results })).findPayments(
        order,
      )
    ).map(({ state }) => state);

  it('sólo da por bueno un pago completo, en pesos, de esta orden y no devuelto', async () => {
    expect(await statesOf([payment])).toEqual(['ok']);
    expect(await statesOf([{ ...payment, transaction_amount: '4900.00' }])).toEqual([
      'ok',
    ]);
    for (const [change, state] of [
      [{ status: 'pending' }, 'open'],
      [{ status: 'in_mediation' }, 'open'],
      [{ currency_id: 'USD' }, 'open'],
      [{ transaction_amount: 1 }, 'open'],
      [{ status: 'rejected' }, 'none'],
      [{ status: 'cancelled' }, 'none'],
      [{ status: 'refunded' }, 'void'],
      [{ status: 'charged_back' }, 'void'],
      [{ transaction_amount_refunded: PRICE }, 'void'],
    ])
      expect(await statesOf([{ ...payment, ...change }])).toEqual([state]);
    expect(await statesOf([{ ...payment, external_reference: 'otra' }])).toEqual([]);
  });
  it('busca en todo el año y el enlace de pago vence', async () => {
    const send = vi.fn(async () =>
      Response.json({ results: [], init_point: 'https://www.mercadopago.com.ar/x' }),
    );
    const mercadoPago = createMercadoPago('t', send);
    await mercadoPago.findPayments(order);
    expect(send.mock.calls[0][0]).toContain('begin_date=NOW-364DAYS');
    await mercadoPago.createCheckout({ ...order, returnUrl: RETURN_URL });
    const { expires, expiration_date_to: until } = JSON.parse(
      send.mock.calls[1][1].body,
    );
    expect(expires).toBe(true);
    expect(until).toMatch(/-03:00$/);
    expect(Math.round((Date.parse(until) - Date.now()) / DAY)).toBe(3);
  });
  it('no manda a la persona a un sitio que no sea Mercado Pago', async () => {
    const create = (init_point) =>
      createMercadoPago('t', async () => Response.json({ init_point })).createCheckout({
        ...order,
        returnUrl: RETURN_URL,
      });
    await expect(create('https://mercadopago.com.evil.test/x')).rejects.toThrow();
    await expect(create('http://www.mercadopago.com.ar/x')).rejects.toThrow();
    expect(await create('https://www.mercadopago.com.ar/x')).toContain('mercadopago');
  });
});

describe('pausas del paquete', () => {
  it('sin pago no hay pausas; con pago son exactamente 5', async () => {
    const findPayments = vi.fn(async () => []);
    const service = makeService({ findPayments });
    const { code } = await service.startCheckout(WEB);
    expect(await service.status(code)).toMatchObject({ paid: false, remaining: 0 });
    await expect(service.reserve(code, randomUUID())).rejects.toThrow('PACK_EMPTY');
    findPayments.mockResolvedValue(PAID);
    clock += 5_000;
    expect(await service.status(code)).toMatchObject({ paid: true, remaining: 5 });
    for (let i = 0; i < 5; i += 1)
      (await service.reserve(code, randomUUID())).deliver();
    await expect(service.reserve(code, randomUUID())).rejects.toThrow('PACK_EMPTY');
  });
  it('dos pedidos a la vez no gastan más de lo que hay', async () => {
    const service = makeService();
    const code = service.startTrial();
    const first = await service.reserve(code, randomUUID());
    await expect(service.reserve(code, randomUUID())).rejects.toThrow('PACK_EMPTY');
    first.release();
    (await service.reserve(code, randomUUID())).deliver();
    await expect(service.reserve(code, randomUUID())).rejects.toThrow('PACK_EMPTY');
  });
  it('repetir el mismo intento no descuenta otra, hasta 3 veces', async () => {
    const service = makeService();
    const { code } = await service.startCheckout(WEB);
    await service.status(code);
    const use = randomUUID();
    for (let i = 0; i < 3; i += 1) (await service.reserve(code, use)).deliver();
    expect((await service.status(code)).remaining).toBe(4);
    await expect(service.reserve(code, use)).rejects.toThrow('PACK_USE_SPENT');
  });
  it('un guion que la app descarta no gasta la pausa', async () => {
    const service = makeService();
    const code = service.startTrial();
    const use = randomUUID();
    for (let i = 0; i < 3; i += 1) {
      (await service.reserve(code, use)).deliver();
      service.reject(code, use);
    }
    expect((await makeService().status(code)).remaining).toBe(1);
    // Sin un guion que sirva no hay voz del paquete.
    expect(service.voiceSubject(code)).toBeNull();
    (await service.reserve(code, use)).deliver();
    expect((await service.status(code)).remaining).toBe(0);
    await expect(service.reserve(code, randomUUID())).rejects.toThrow('PACK_EMPTY');
  });
  it('descartar no sirve para no pagar nunca', async () => {
    const service = makeService();
    const code = service.startTrial();
    const use = randomUUID();
    expect(() => service.reject(code, use)).toThrow('PACK_USE_INVALID');
    expect(() => service.reject(code, '__proto__')).toThrow('PACK_USE_INVALID');
    for (let i = 0; i < 3; i += 1) {
      (await service.reserve(code, use)).deliver();
      service.reject(code, use);
      expect(() => service.reject(code, use)).toThrow('PACK_USE_INVALID');
    }
    (await service.reserve(code, use)).deliver();
    expect(() => service.reject(code, use)).toThrow('PACK_REJECTIONS_SPENT');
    // Dos pedidos a la vez de una pausa descartada tampoco dan de más.
    expect((await service.status(code)).remaining).toBe(0);
  });
  it('borra los regalos a los 90 días y nunca un paquete pago', async () => {
    const service = makeService();
    const gift = service.startTrial();
    const { code } = await service.startCheckout(WEB);
    await service.status(code);
    clock += 89 * DAY;
    service.removeOldTrials();
    expect((await service.status(gift)).remaining).toBe(1);
    clock += 2 * DAY;
    service.removeOldTrials();
    await expect(service.status(gift)).rejects.toThrow('PACK_NOT_FOUND');
    expect((await makeService().status(code)).remaining).toBe(5);
  });
  it('conserva las pausas al reiniciar y no guarda el código', async () => {
    const service = makeService();
    const { code } = await service.startCheckout(WEB);
    await service.status(code);
    (await service.reserve(code, randomUUID())).deliver();
    await service.reserve(code, randomUUID());
    expect(await makeService().status(code)).toMatchObject({ remaining: 4 });
    expect(readFileSync(join(dir, 'packs.json'), 'utf-8')).not.toContain(code);
  });
  it('una devolución anula el paquete y una caída de Mercado Pago no', async () => {
    const findPayments = vi.fn(async () => PAID);
    const service = makeService({ findPayments });
    const { code } = await service.startCheckout(WEB);
    await service.status(code);
    clock += 86_400_001;
    findPayments.mockRejectedValueOnce(new Error('caído'));
    expect((await service.status(code)).remaining).toBe(5);
    clock += 60_001;
    findPayments.mockResolvedValue([{ id: '1', state: 'void' }]);
    expect((await service.status(code)).remaining).toBe(0);
  });
  it('reintentar un pago conserva el código', async () => {
    const service = makeService({ findPayments: async () => [] });
    const { code } = await service.startCheckout(WEB);
    expect((await service.startCheckout(WEB, code)).code).toBe(code);
    expect((await service.startCheckout(WEB, service.startTrial())).code).not.toBe(
      code,
    );
  });
  it('si el pago anterior ya entró, no cobra dos veces', async () => {
    const findPayments = vi.fn(async () => []);
    const service = makeService({ findPayments });
    const { code } = await service.startCheckout(WEB);
    findPayments.mockResolvedValue(PAID);
    expect(await service.startCheckout(WEB, code)).toEqual({ code, checkoutUrl: null });
  });
  it('quien pagó y vuelve a los 31 días conserva su compra', async () => {
    const findPayments = vi.fn(async () => []);
    const service = makeService({ findPayments });
    const { code } = await service.startCheckout(WEB);
    clock += 31 * DAY;
    findPayments.mockRejectedValue(new Error('caído'));
    await service.startCheckout(WEB);
    await vi.waitFor(() => expect(findPayments).toHaveBeenCalledTimes(1));
    // Consulta fallida: la orden sigue.
    await expect(service.status(code)).rejects.toThrow('PAYMENT_CHECK_FAILED');
    findPayments.mockClear();
    clock += 2 * DAY;
    findPayments.mockResolvedValue(PAID);
    await service.startCheckout(WEB);
    await vi.waitFor(() => expect(findPayments).toHaveBeenCalledOnce());
    expect(await service.status(code)).toMatchObject({ remaining: 5 });
  });
  it('una orden vieja se borra sólo si nadie la pagó', async () => {
    const findPayments = vi.fn(async () => [{ id: '9', state: 'open' }]);
    const service = makeService({ findPayments });
    const { code } = await service.startCheckout(WEB);
    clock += 31 * DAY;
    await service.startCheckout(WEB);
    await vi.waitFor(() => expect(findPayments).toHaveBeenCalled());
    await expect(service.status(code)).resolves.toMatchObject({ paid: false });
    clock += 2 * DAY;
    findPayments.mockResolvedValue([{ id: '9', state: 'none' }]);
    await service.startCheckout(WEB);
    await vi.waitFor(() =>
      expect(service.status(code)).rejects.toThrow('PACK_NOT_FOUND'),
    );
  });
  it('si cambió el precio, consulta antes de cobrar y respeta el enlace viejo', async () => {
    const findPayments = vi.fn(async () => []);
    const createCheckout = vi.fn(async () => 'https://www.mercadopago.com.ar/x');
    const payments = { findPayments, createCheckout };
    const { code } = await makeService(payments).startCheckout(WEB);
    const dearer = makeService(payments, { priceArs: 7900 });
    expect((await dearer.startCheckout(WEB, code)).code).toBe(code);
    expect(createCheckout.mock.lastCall[0].priceArs).toBe(7900);
    await dearer.status(code);
    expect(findPayments.mock.lastCall[0].priceArs).toBe(PRICE);
    findPayments.mockResolvedValue(PAID);
    expect(await dearer.startCheckout(WEB, code)).toEqual({ code, checkoutUrl: null });
    expect(createCheckout).toHaveBeenCalledTimes(2);
  });
  it('si no puede consultar el pago anterior, no cobra otra vez', async () => {
    const findPayments = vi.fn(async () => []);
    const createCheckout = vi.fn(async () => 'https://www.mercadopago.com.ar/x');
    const service = makeService({ findPayments, createCheckout });
    const { code } = await service.startCheckout(WEB);
    findPayments.mockRejectedValue(new Error('caído'));
    await expect(service.startCheckout(WEB, code)).rejects.toThrow(
      'PAYMENT_CHECK_FAILED',
    );
    expect(createCheckout).toHaveBeenCalledOnce();
  });
  it('tras una devolución, la compra nueva trae 5 pausas y otro código', async () => {
    const findPayments = vi.fn(async () => PAID);
    const service = makeService({ findPayments });
    const { code } = await service.startCheckout(WEB);
    await service.status(code);
    for (let i = 0; i < 3; i += 1)
      (await service.reserve(code, randomUUID())).deliver();
    findPayments.mockResolvedValue([{ id: '1', state: 'void' }]);
    const again = await service.startCheckout(WEB, code);
    expect(again.code).not.toBe(code);
    // Devuelto no es «esperando el pago».
    expect(await service.status(code)).toMatchObject({ paid: true, remaining: 0 });
    findPayments.mockResolvedValue([{ id: '2', state: 'ok' }]);
    expect(await service.status(again.code)).toMatchObject({ remaining: 5 });
  });
  it('un pago que ya no aparece en la búsqueda no es una devolución', async () => {
    const findPayments = vi.fn(async () => PAID);
    const service = makeService({ findPayments });
    const { code } = await service.startCheckout(WEB);
    await service.status(code);
    clock += 400 * DAY;
    findPayments.mockResolvedValue([]);
    expect(await service.status(code)).toMatchObject({ remaining: 5 });
    expect(findPayments).toHaveBeenCalledTimes(2);
  });
  it('dos consultas a la vez comparten la respuesta', async () => {
    const answers = [];
    const findPayments = vi.fn(() => new Promise((resolve) => answers.push(resolve)));
    const service = makeService({ findPayments });
    const { code } = await service.startCheckout(WEB);
    const first = service.status(code);
    clock += 5_000;
    const second = service.status(code);
    expect(answers).toHaveLength(1);
    answers[0](PAID);
    expect((await first).remaining).toBe(5);
    expect((await second).remaining).toBe(5);
  });
  it('usar una pausa revisa la devolución una vez por día', async () => {
    const findPayments = vi.fn(async () => PAID);
    const service = makeService({ findPayments });
    const { code } = await service.startCheckout(WEB);
    (await service.reserve(code, randomUUID())).deliver();
    findPayments.mockResolvedValue([{ id: '1', state: 'void' }]);
    (await service.reserve(code, randomUUID())).deliver();
    clock += DAY + 1;
    await expect(service.reserve(code, randomUUID())).rejects.toThrow('PACK_EMPTY');
  });
  it('si el disco falla al entregar, no se cae, descuenta igual y reintenta', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const logger = { error: vi.fn() };
      const service = makeService({}, { logger });
      const code = service.startTrial();
      const use = await service.reserve(code, randomUUID());
      const blocked = join(dir, 'packs.json.tmp');
      mkdirSync(blocked);
      expect(() => use.deliver()).not.toThrow();
      expect((await service.status(code)).remaining).toBe(0);
      expect(logger.error.mock.calls.flat().join()).not.toContain(code);
      // Tampoco entrega un código que no pudo guardar.
      expect(() => service.startTrial()).toThrow();
      rmSync(blocked, { recursive: true });
      vi.advanceTimersByTime(30_000);
      expect((await makeService().status(code)).remaining).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
  it('una sola conexión no agota los regalos ni las compras de todos', async () => {
    const service = makeService();
    const home = '2800:810:1:2';
    service.startTrial(`${home}::1`);
    service.startTrial(`${home}:9:9:9:9`);
    expect(() => service.startTrial('2800:0810:0001:0002::7')).toThrow(
      'TRIALS_EXHAUSTED',
    );
    expect(() => service.startTrial(`${home}::3`)).toThrow('TRIALS_EXHAUSTED');
    expect(service.startTrial('200.1.1.1')).toMatch(/^PAUSA-/);
    for (let i = 0; i < 10; i += 1) await service.startCheckout(WEB, null, '200.1.1.1');
    await expect(service.startCheckout(WEB, null, '200.1.1.1')).rejects.toThrow(
      'PACK_RATE_LIMIT',
    );
    await service.startCheckout(WEB, null, '200.1.1.2');
    expect(readFileSync(join(dir, 'packs.json'), 'utf-8')).not.toMatch(
      /200\.1\.|2800:/,
    );
  });
  it('limita las pausas de regalo por día', () => {
    const service = makeService();
    for (let i = 0; i < 10; i += 1) service.startTrial(`10.0.0.${i}`);
    expect(() => service.startTrial()).toThrow('TRIALS_EXHAUSTED');
    clock += 86_400_001;
    expect(service.startTrial()).toMatch(/^PAUSA-/);
  });
});

describe('por HTTP', () => {
  let server;
  let store;
  let url;
  let generateScript;
  async function start(options = {}) {
    store = await createAccountStore({
      fallbackPath: join(dir, 'app-store.json'),
      forceEngine: 'json',
    });
    // Contesta lo mismo que un proveedor de IA; el guion en sí no importa acá.
    generateScript = vi.fn(async () => {
      throw new Error('PROVIDER_ERROR');
    });
    server = createServer(
      createAppHandler({
        store,
        sessionPepper: 'p',
        voiceAccessSecret: SECRET,
        voiceGuestsEnabled: true,
        allowedOrigins: new Set([WEB, IPHONE]),
        ai: { generateScript },
        packs: makeService(),
        ...options,
      }),
    );
    await new Promise((resolve) => server.listen(0, resolve));
    url = `http://127.0.0.1:${server.address().port}`;
  }
  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  });
  const post = (path, body = {}, headers = {}) =>
    fetch(`${url}${path}`, {
      method: 'POST',
      headers: { Origin: WEB, 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  const offer = async (origin) =>
    (await fetch(`${url}/api/pack/offer`, { headers: { Origin: origin } })).json();

  it('vende en la web y nunca dentro de la app de iPhone', async () => {
    await start();
    expect(await offer(WEB)).toEqual({
      enabled: true,
      sales: true,
      priceArs: PRICE,
      credits: 5,
    });
    expect(await offer(IPHONE)).toEqual({ enabled: false });
    for (const path of ['trial', 'checkout', 'status'])
      expect((await post(`/api/pack/${path}`, {}, { Origin: IPHONE })).status).toBe(
        403,
      );
  });
  it('sin motor de IA no ofrece nada', async () => {
    // Tampoco con el motor anterior: el permiso y la política nombran a Anthropic.
    await start({ ai: { apiKey: 'k', callProvider: vi.fn() } });
    expect(await offer(WEB)).toEqual({ enabled: false });
    expect((await post('/api/pack/checkout')).status).toBe(403);
  });
  it('si la IA no contesta no cobra ni anota una orden, y lo ya pagado vale', async () => {
    const canWrite = vi.fn(async () => true);
    const createCheckout = vi.fn(async () => 'https://www.mercadopago.com.ar/x');
    let found = [];
    const packs = makeService(
      { createCheckout, findPayments: async () => found },
      { canWrite },
    );
    const { code } = await packs.startCheckout(WEB);
    canWrite.mockResolvedValue(false);
    for (const known of [undefined, code])
      await expect(packs.startCheckout(WEB, known)).rejects.toThrow('SALES_PAUSED');
    expect(createCheckout).toHaveBeenCalledOnce();
    const saved = JSON.parse(readFileSync(join(dir, 'packs.json'), 'utf-8'));
    expect(Object.keys(saved.packs)).toHaveLength(1);

    found = PAID;
    clock += 5000;
    expect(await packs.startCheckout(WEB, code)).toEqual({ code, checkoutUrl: null });
  });
  it('con la venta en pausa no cobra ni regala, y entrega lo ya pagado', async () => {
    let paused = false;
    const createCheckout = vi.fn(async () => 'https://www.mercadopago.com.ar/x');
    let found = [];
    const packs = makeService(
      { createCheckout, findPayments: async () => found },
      { canSell: () => !paused },
    );
    const generatePaid = vi.fn(async () => ({ title: 'de quien pagó' }));
    await start({ packs, ai: { generateScript: generatePaid } });
    const { code } = await (await post('/api/pack/checkout')).json();
    paused = true;
    expect(await offer(WEB)).toMatchObject({ enabled: true, sales: false });
    expect((await post('/api/pack/trial')).status).toBe(429);
    for (const body of [{}, { code }]) {
      const res = await post('/api/pack/checkout', body);
      expect([res.status, await res.json()]).toEqual([409, { error: 'SALES_PAUSED' }]);
    }
    expect(createCheckout).toHaveBeenCalledOnce();

    // El enlace que ya tenía sigue vivo: si paga igual, recibe sus pausas.
    found = PAID;
    clock += 5000;
    expect(await (await post('/api/pack/checkout', { code })).json()).toEqual({
      code,
      checkoutUrl: null,
    });
    const payload = {
      operational: { duration: 5, voiceVariant: 'es-AR' },
      personal: [{ label: 'Momento del día', value: 'Ahora' }],
      context: [],
    };
    const headers = { 'X-Pausa-Pack': code, 'X-Pausa-Use': randomUUID() };
    expect((await post('/api/generate-script', { payload }, headers)).status).toBe(200);
    await vi.waitFor(async () =>
      expect(await (await post('/api/pack/status', { code })).json()).toMatchObject({
        remaining: 4,
      }),
    );
  });
  it('el guion de un regalo gasta de su parte y el pago, de la general', async () => {
    const paid = vi.fn(async () => ({}));
    const gift = vi.fn(async () => ({}));
    await start({ ai: { generateScript: paid, generateGiftScript: gift } });
    const payload = {
      operational: { duration: 5, voiceVariant: 'es-AR' },
      personal: [{ label: 'Momento del día', value: 'Ahora' }],
      context: [],
    };
    const ask = async (path) => {
      const { code } = await (await post(path)).json();
      const headers = { 'X-Pausa-Pack': code, 'X-Pausa-Use': randomUUID() };
      expect((await post('/api/generate-script', { payload }, headers)).status).toBe(
        200,
      );
    };
    await ask('/api/pack/trial');
    expect([gift.mock.calls.length, paid.mock.calls.length]).toEqual([1, 0]);
    await ask('/api/pack/checkout');
    expect([gift.mock.calls.length, paid.mock.calls.length]).toEqual([1, 1]);
  });
  it('un guion que falla no descuenta la pausa', async () => {
    await start();
    const { code } = await (await post('/api/pack/trial')).json();
    const payload = {
      operational: { duration: 5, voiceVariant: 'es-AR' },
      personal: [{ label: 'Momento del día', value: 'Ahora' }],
      context: [],
    };
    const headers = { 'X-Pausa-Pack': code, 'X-Pausa-Use': randomUUID() };
    expect((await post('/api/generate-script', { payload }, headers)).status).toBe(500);
    expect(generateScript).toHaveBeenCalledOnce();
    await vi.waitFor(async () =>
      expect(await (await post('/api/pack/status', { code })).json()).toMatchObject({
        remaining: 1,
      }),
    );
  });
  it('si la persona se va mientras se confirma el pago, no se llama a la IA', async () => {
    const release = vi.fn();
    let confirm;
    const reserve = vi.fn(() => new Promise((resolve) => (confirm = resolve)));
    await start({ packs: { ...makeService(), reserve } });
    const leave = new AbortController();
    const request = fetch(`${url}/api/generate-script`, {
      method: 'POST',
      headers: { Origin: WEB },
      body: '{}',
      signal: leave.signal,
    }).catch(() => null);
    await vi.waitFor(() => expect(reserve).toHaveBeenCalled());
    leave.abort();
    await request;
    await new Promise((resolve) => setTimeout(resolve, 50));
    confirm({ release, deliver: vi.fn() });
    await vi.waitFor(() => expect(release).toHaveBeenCalled());
    expect(generateScript).not.toHaveBeenCalled();
  });
  it('la app avisa por HTTP que descartó un guion', async () => {
    const packs = makeService();
    await start({ packs });
    const code = packs.startTrial();
    const useId = randomUUID();
    (await packs.reserve(code, useId)).deliver();
    expect((await post('/api/pack/reject', { code, useId })).status).toBe(204);
    expect((await packs.status(code)).remaining).toBe(1);
    expect((await post('/api/pack/reject', { code, useId })).status).toBe(400);
    expect(
      (await post('/api/pack/reject', { code, useId }, { Origin: IPHONE })).status,
    ).toBe(403);
  });
  it('sin código o con uno inventado no llega a la IA', async () => {
    await start();
    expect((await post('/api/generate-script')).status).toBe(404);
    for (const code of ['PAUSA-2222-2222-2222', '__proto__', "' OR 1=1"])
      expect((await post('/api/pack/status', { code })).status).toBe(404);
    expect([400, 404]).toContain((await post('/api/pack/status', null)).status);
    expect(generateScript).not.toHaveBeenCalled();
  });
  it('la voz deja el cupo de invitados sólo tras una pausa entregada', async () => {
    const packs = makeService();
    await start({ packs });
    let code = packs.startTrial();
    const voice = async () =>
      (await post('/api/account/voice-token', {}, { 'X-Pausa-Pack': code })).json();
    expect((await voice()).guest).toBe(true);
    (await packs.reserve(code, randomUUID())).deliver();
    const gift = await voice();
    expect(gift.guest).toBeUndefined();
    expect(gift.token).toContain('.gift_');
    code = (await packs.startCheckout(WEB)).code;
    await packs.status(code);
    (await packs.reserve(code, randomUUID())).deliver();
    const { token } = await voice();
    expect(token).toContain('.pack_');
    expect(token).not.toContain(code);
  });
});
