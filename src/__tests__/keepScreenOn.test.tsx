import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useKeepScreenOn } from '../hooks/useKeepScreenOn';

let held = 0;
let request: ReturnType<typeof vi.fn>;
const settle = () => act(async () => {});
const visibility = (value: DocumentVisibilityState) => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(value);
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  held = 0;
  request = vi.fn(async () => {
    held += 1;
    let released = false;
    return {
      release: async () => {
        if (!released) held -= 1;
        released = true;
      },
    };
  });
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: { request },
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'wakeLock');
});

describe('pantalla encendida durante la pausa', () => {
  it('la pide mientras suena y la suelta al pausar', async () => {
    const { rerender } = renderHook(({ on }) => useKeepScreenOn(on), {
      initialProps: { on: false },
    });
    await settle();
    expect(request).not.toHaveBeenCalled();
    rerender({ on: true });
    await settle();
    expect(held).toBe(1);
    rerender({ on: false });
    await settle();
    expect(held).toBe(0);
  });

  it('si el permiso llega después de salir, no la deja encendida', async () => {
    const { unmount } = renderHook(() => useKeepScreenOn(true));
    unmount();
    await settle();
    expect(request).toHaveBeenCalledTimes(1);
    expect(held).toBe(0);
  });

  it('al volver de otra app la pide otra vez, sin acumular', async () => {
    const { unmount } = renderHook(() => useKeepScreenOn(true));
    await settle();
    visibility('hidden');
    await settle();
    expect(request).toHaveBeenCalledTimes(1);
    visibility('visible');
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    expect(held).toBe(1);
    unmount();
    await settle();
    expect(held).toBe(0);
  });

  it('sin soporte o con el pedido rechazado, no rompe nada', async () => {
    request.mockRejectedValue(new Error('batería baja'));
    renderHook(() => useKeepScreenOn(true));
    await settle();
    Reflect.deleteProperty(navigator, 'wakeLock');
    expect(() => renderHook(() => useKeepScreenOn(true))).not.toThrow();
  });
});
