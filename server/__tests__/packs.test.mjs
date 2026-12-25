import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

let dir;
let clock;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pausa-packs-'));
  clock = 1_800_000_000_000;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function makeService(payments = {}) {
  return createPackService({
    priceArs: PRICE,
    returnUrls: [RETURN_URL],
    ledgerPath: join(dir, 'packs.json'),
    now: () => clock,
    payments: {
      createCheckout: vi.fn(async () => 'https://www.mercadopago.com.ar/checkout/x'),
      countPaid: vi.fn(async () => 1),
      ...payments,
    },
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
    external_reference: 'orden-1',
    status: 'approved',
    currency_id: 'ARS',
    transaction_amount: PRICE,
    transaction_amount_refunded: 0,
  };
  const paidWith = (results) =>
    createMercadoPago('t', async () => Response.json({ results })).countPaid(order);

  it('sólo cuenta pagos completos, en pesos, de esta orden y no devueltos', async () => {
    expect(await paidWith([payment])).toBe(1);
    expect(await paidWith([{ ...payment, transaction_amount: '4900.00' }])).toBe(1);
    for (const change of [
      { status: 'pending' },
      { status: 'rejected' },
      { status: 'refunded' },
      { currency_id: 'USD' },
      { transaction_amount: 1 },
      { transaction_amount_refunded: PRICE },
      { external_reference: 'otra' },
    ])
      expect(await paidWith([{ ...payment, ...change }])).toBe(0);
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
    const countPaid = vi.fn(async () => 0);
    const service = makeService({ countPaid });
    const { code } = await service.startCheckout(WEB);
    expect(await service.status(code)).toMatchObject({ paid: false, remaining: 0 });
    expect(() => service.reserve(code, randomUUID())).toThrow('PACK_EMPTY');
    countPaid.mockResolvedValue(1);
    clock += 5_000;
    expect(await service.status(code)).toMatchObject({ paid: true, remaining: 5 });
    for (let i = 0; i < 5; i += 1) service.reserve(code, randomUUID()).deliver();
    expect(() => service.reserve(code, randomUUID())).toThrow('PACK_EMPTY');
  });
  it('dos pedidos a la vez no gastan más de lo que hay', () => {
    const service = makeService();
    const code = service.startTrial();
    const first = service.reserve(code, randomUUID());
    expect(() => service.reserve(code, randomUUID())).toThrow('PACK_EMPTY');
    first.release();
    service.reserve(code, randomUUID()).deliver();
    expect(() => service.reserve(code, randomUUID())).toThrow('PACK_EMPTY');
  });
  it('repetir el mismo intento no descuenta otra, hasta 3 veces', async () => {
    const service = makeService();
    const { code } = await service.startCheckout(WEB);
    await service.status(code);
    const use = randomUUID();
    for (let i = 0; i < 3; i += 1) service.reserve(code, use).deliver();
    expect((await service.status(code)).remaining).toBe(4);
    expect(() => service.reserve(code, use)).toThrow('PACK_USE_SPENT');
  });
  it('conserva las pausas al reiniciar y no guarda el código', async () => {
    const service = makeService();
    const { code } = await service.startCheckout(WEB);
    await service.status(code);
    service.reserve(code, randomUUID()).deliver();
    service.reserve(code, randomUUID());
    expect(await makeService().status(code)).toMatchObject({ remaining: 4 });
    expect(readFileSync(join(dir, 'packs.json'), 'utf-8')).not.toContain(code);
  });
  it('una devolución anula el paquete y una caída de Mercado Pago no', async () => {
    const countPaid = vi.fn(async () => 1);
    const service = makeService({ countPaid });
    const { code } = await service.startCheckout(WEB);
    await service.status(code);
    clock += 86_400_001;
    countPaid.mockRejectedValueOnce(new Error('caído'));
    expect((await service.status(code)).remaining).toBe(5);
    countPaid.mockResolvedValue(0);
    expect((await service.status(code)).remaining).toBe(0);
  });
  it('reintentar un pago conserva el código', async () => {
    const service = makeService({ countPaid: async () => 0 });
    const { code } = await service.startCheckout(WEB);
    expect((await service.startCheckout(WEB, code)).code).toBe(code);
    expect((await service.startCheckout(WEB, service.startTrial())).code).not.toBe(
      code,
    );
  });
  it('si el pago anterior ya entró, no cobra dos veces', async () => {
    const countPaid = vi.fn(async () => 0);
    const service = makeService({ countPaid });
    const { code } = await service.startCheckout(WEB);
    countPaid.mockResolvedValue(1);
    expect(await service.startCheckout(WEB, code)).toEqual({ code, checkoutUrl: null });
  });
  it('limita las pausas de regalo por día', () => {
    const service = makeService();
    for (let i = 0; i < 10; i += 1) service.startTrial();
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
        ai: { apiKey: 'k', callProvider: generateScript },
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
    expect(await offer(WEB)).toEqual({ enabled: true, priceArs: PRICE, credits: 5 });
    expect(await offer(IPHONE)).toEqual({ enabled: false });
    for (const path of ['trial', 'checkout', 'status'])
      expect((await post(`/api/pack/${path}`, {}, { Origin: IPHONE })).status).toBe(
        403,
      );
  });
  it('sin motor de IA no ofrece nada', async () => {
    await start({ ai: { apiKey: '' } });
    expect(await offer(WEB)).toEqual({ enabled: false });
    expect((await post('/api/pack/checkout')).status).toBe(403);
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
    packs.reserve(code, randomUUID()).deliver();
    const gift = await voice();
    expect(gift.guest).toBeUndefined();
    expect(gift.token).toContain('.gift_');
    code = (await packs.startCheckout(WEB)).code;
    await packs.status(code);
    packs.reserve(code, randomUUID()).deliver();
    const { token } = await voice();
    expect(token).toContain('.pack_');
    expect(token).not.toContain(code);
  });
});
