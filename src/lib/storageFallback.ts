/**
 * Algunos navegadores bloquean el almacenamiento y lanzan un error con sólo
 * nombrar `localStorage`. Sin este reemplazo la app entera queda en blanco.
 * Debe importarse antes que cualquier módulo que use `localStorage`.
 */
function createMemoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    key: (index) => [...items.keys()][index] ?? null,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, String(value)),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
  };
}

/** Devuelve true si hubo que usar la memoria de la pestaña. */
export function ensureLocalStorage(scope: Window = window): boolean {
  try {
    if (scope.localStorage) return false;
  } catch {
    // Bloqueado: sigue con el reemplazo.
  }
  try {
    Object.defineProperty(scope, 'localStorage', {
      configurable: true,
      value: createMemoryStorage(),
    });
    return true;
  } catch {
    return false;
  }
}

ensureLocalStorage();
