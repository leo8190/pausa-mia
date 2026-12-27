/** Evento de Chrome, todavía fuera de los tipos estándar. */
export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

/**
 * Chrome ofrece instalar una sola vez por carga, casi siempre en la portada. Se guarda
 * fuera de React para que siga a mano al terminar la pausa. No sale del dispositivo.
 */
let deferred: BeforeInstallPromptEvent | null = null;
/** Recién instalada desde esta pestaña: ya no hay que explicar cómo se hace. */
let installed = false;
const listeners = new Set<() => void>();

export function setInstallPrompt(next: BeforeInstallPromptEvent | null): void {
  deferred = next;
  listeners.forEach((listener) => listener());
}

export function setJustInstalled(value: boolean): void {
  installed = value;
  setInstallPrompt(null);
}

export const getInstallPrompt = () => deferred;
export const wasJustInstalled = () => installed;

export function subscribeToInstallPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  setInstallPrompt(event as BeforeInstallPromptEvent);
});
window.addEventListener('appinstalled', () => setJustInstalled(true));
