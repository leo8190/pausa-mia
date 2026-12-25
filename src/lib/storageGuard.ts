/**
 * Con cookies y datos del sitio bloqueados, sólo nombrar `localStorage` lanza un
 * error y la página quedaba en blanco. En ese caso se usa una memoria temporal:
 * la meditación funciona y nada queda guardado al cerrar.
 */
export function createMemoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, String(value));
    },
    removeItem: (key) => {
      values.delete(key);
    },
    clear: () => values.clear(),
  };
}

export function ensureUsableStorage(target: Window = window): void {
  try {
    void target.localStorage;
  } catch {
    Object.defineProperty(target, 'localStorage', {
      configurable: true,
      value: createMemoryStorage(),
    });
  }
}

ensureUsableStorage();
