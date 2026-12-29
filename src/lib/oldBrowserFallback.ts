/**
 * iPhones con iOS anterior a 15.4 y navegadores de antes de 2022 no tienen estas dos
 * funciones: sin ellas no se puede dar el permiso de estadísticas ni usar el paquete.
 * Debe importarse antes que el resto de la app.
 */
function randomUuidV4(source: Crypto): ReturnType<Crypto['randomUUID']> {
  const bytes = source.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function timeoutSignal(milliseconds: number): AbortSignal {
  const controller = new AbortController();
  setTimeout(
    () =>
      controller.abort(new DOMException('The operation timed out.', 'TimeoutError')),
    milliseconds,
  );
  return controller.signal;
}

export function ensureModernApis(
  source: Crypto = crypto,
  signals: typeof AbortSignal = AbortSignal,
): void {
  if (typeof source.randomUUID !== 'function') {
    Object.defineProperty(source, 'randomUUID', {
      configurable: true,
      value: () => randomUuidV4(source),
    });
  }
  if (typeof signals.timeout !== 'function') {
    Object.defineProperty(signals, 'timeout', {
      configurable: true,
      value: timeoutSignal,
    });
  }
}

ensureModernApis();
