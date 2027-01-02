import { useEffect } from 'react';

type Lock = { release: () => Promise<void> };

/** Navegador sin soporte (iPhone anterior a 16.4): se comporta como siempre. */
function requestLock(): Promise<Lock> | undefined {
  try {
    return (
      navigator as { wakeLock?: { request: (type: 'screen') => Promise<Lock> } }
    ).wakeLock?.request('screen');
  } catch {
    return undefined;
  }
}

/**
 * Mientras suena una pausa, la pantalla no se apaga sola: nadie la toca por varios minutos y
 * el teléfono, al dormirse en un silencio, puede no llegar a la frase que sigue. Bloquearla a
 * mano sigue funcionando. Al pausar, detener o terminar vuelve todo a lo normal.
 */
export function useKeepScreenOn(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    let disposed = false;
    let lock: Lock | null = null;
    let asking = false;
    const release = (held: Lock) => void held.release().catch(() => {});
    const ask = () => {
      if (asking || document.visibilityState === 'hidden') return;
      const request = requestLock();
      if (!request) return;
      asking = true;
      request
        .then((granted) => {
          // El permiso puede llegar tarde: no se deja la pantalla prendida de más.
          if (disposed) release(granted);
          else {
            if (lock) release(lock);
            lock = granted;
          }
        })
        .catch(() => {})
        .finally(() => {
          asking = false;
        });
    };
    ask();
    // El navegador la suelta al cambiar de app; al volver se pide de nuevo.
    document.addEventListener('visibilitychange', ask);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', ask);
      if (lock) release(lock);
    };
  }, [active]);
}
