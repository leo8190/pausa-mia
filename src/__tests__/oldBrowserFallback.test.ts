import { afterEach, describe, expect, it, vi } from 'vitest';
import { ensureModernApis } from '../lib/oldBrowserFallback';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function oldCrypto(): Crypto {
  return {
    getRandomValues: (array: Uint8Array) => crypto.getRandomValues(array),
  } as unknown as Crypto;
}

function oldAbortSignal(): typeof AbortSignal {
  return class {} as unknown as typeof AbortSignal;
}

describe('oldBrowserFallback', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('da identificadores v4 distintos cuando falta crypto.randomUUID', () => {
    const source = oldCrypto();
    ensureModernApis(source, oldAbortSignal());
    const ids = Array.from({ length: 200 }, () => source.randomUUID());
    expect(ids.every((id) => UUID_V4.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(200);
  });

  it('corta el pedido a tiempo cuando falta AbortSignal.timeout', () => {
    vi.useFakeTimers();
    const signals = oldAbortSignal();
    ensureModernApis(oldCrypto(), signals);
    const signal = signals.timeout(2000);
    vi.advanceTimersByTime(1999);
    expect(signal.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(signal.aborted).toBe(true);
    expect(signal.reason.name).toBe('TimeoutError');
  });

  it('no toca las funciones que el navegador ya trae', () => {
    const randomUUID = vi.fn();
    const timeout = vi.fn();
    const source = { randomUUID } as unknown as Crypto;
    const signals = { timeout } as unknown as typeof AbortSignal;
    ensureModernApis(source, signals);
    expect(source.randomUUID).toBe(randomUUID);
    expect(signals.timeout).toBe(timeout);
  });
});
