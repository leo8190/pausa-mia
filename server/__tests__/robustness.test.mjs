import { createServer } from 'node:http';
import { connect } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppHandler } from '../accountServer.mjs';
import { readBodyLimited } from '../core.mjs';

const ORIGIN = 'https://example.test';
let server;

async function start(store = {}) {
  const handler = createAppHandler({
    store,
    sessionPepper: 'p'.repeat(40),
    allowedOrigins: new Set([ORIGIN]),
  });
  server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server.address().port;
}

/** fetch corrige las direcciones raras; hace falta escribirlas a mano. */
function rawStatus(port, method, target, body = '', headers = '') {
  return new Promise((resolve, reject) => {
    let output = '';
    const socket = connect(port, '127.0.0.1');
    socket.on('data', (data) => (output += data));
    socket.on('error', reject);
    socket.on('close', () => resolve(Number(output.split(' ')[1])));
    socket.write(
      `${method} ${target} HTTP/1.1\r\nHost: a\r\nOrigin: ${ORIGIN}\r\nConnection: close\r\n${headers}Content-Length: ${body.length}\r\n\r\n${body}`,
    );
  });
}

afterEach(async () => {
  vi.restoreAllMocks();
  if (server) await new Promise((resolve) => server.close(resolve));
  server = undefined;
});

describe('peticiones raras', () => {
  it.each(['//', 'http://['])('responde 400 a la dirección %s', async (target) => {
    const port = await start();
    expect(await rawStatus(port, 'GET', target)).toBe(400);
  });

  it('una falla del almacén responde 500 y el servidor sigue', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const port = await start({
      getSessionByTokenHash() {
        throw new Error('DB_DOWN');
      },
    });
    const { getSessionCookieName } = await import('../accountAuth.mjs');
    const cookie = `Cookie: ${getSessionCookieName()}=x\r\n`;
    expect(await rawStatus(port, 'GET', '/api/account/status', '', cookie)).toBe(500);
    expect(await rawStatus(port, 'GET', '/api/health')).toBe(200);
  });

  it.each(['/api/visit', '/api/account/register', '/api/account/login'])(
    '%s responde 400 a un cuerpo null',
    async (path) => {
      const port = await start();
      expect(await rawStatus(port, 'POST', path, 'null')).toBe(400);
    },
  );

  it('conserva los acentos partidos entre dos trozos', async () => {
    const whole = Buffer.from('{"n":"Iñaki"}');
    const cut = whole.indexOf(0xc3) + 1;
    async function* request() {
      yield whole.subarray(0, cut);
      yield whole.subarray(cut);
    }
    expect(await readBodyLimited(request())).toBe('{"n":"Iñaki"}');
  });
});
