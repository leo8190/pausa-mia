import { describe, expect, it } from 'vitest';
import { clientNetwork } from '../clientNetwork.mjs';
import { buildClaudeAi } from '../index.mjs';

describe('clientNetwork', () => {
  it('todas las direcciones de un bloque /64 son la misma conexión', () => {
    for (const ip of [
      '2800:810:1:2::1',
      '2800:810:1:2:ffff:9:9:9',
      '2800:0810:0001:0002::ABCD',
      '2800:810:1:2::',
    ])
      expect(clientNetwork(ip)).toBe('2800:810:1:2::/64');
    expect(clientNetwork('2800:810:1:3::1')).toBe('2800:810:1:3::/64');
    expect(clientNetwork('2800::2:3:4:5:6')).toBe('2800:0:0:2::/64');
    expect(clientNetwork('::1')).toBe('0:0:0:0::/64');
  });
  it('una IPv4 se cuenta entera, también escrita como IPv6', () => {
    for (const ip of ['200.1.1.9', '::ffff:200.1.1.9', '::FFFF:c801:109'])
      expect(clientNetwork(ip)).toBe('200.1.1.9');
    expect(clientNetwork('200.1.1.8')).not.toBe(clientNetwork('200.1.1.9'));
  });
  it('sin dirección no falla', () => {
    expect(clientNetwork(undefined)).toBe('');
    expect(clientNetwork('fe80::1%eth0')).toBe('fe80::1%eth0');
  });
  it('los pedidos a la IA tampoco se saltan el tope cambiando de dirección', () => {
    const { limiter, getClient } = buildClaudeAi({
      AI_SCRIPT_ENGINE: 'claude',
      ANTHROPIC_API_KEY: 'k',
    });
    const allowed = Array.from({ length: 5 }, (_, i) =>
      limiter.allow(
        getClient({ headers: {}, socket: { remoteAddress: `2800:810:1:2::${i}` } }),
      ),
    );
    expect(allowed).toEqual([true, true, true, false, false]);
  });
});
