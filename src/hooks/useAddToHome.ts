import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { isInAppBrowser } from '../lib/inAppBrowser';
import {
  getInstallPrompt,
  setInstallPrompt,
  setJustInstalled,
  subscribeToInstallPrompt,
  wasJustInstalled,
} from '../lib/installPrompt';

export type AddToHomeState = {
  canPrompt: boolean;
  isInstalled: boolean;
  promptInstall: () => Promise<boolean>;
  hint: string | null;
};

export const ADD_TO_HOME_HINT =
  'En el menú del navegador podés "Agregar a inicio" o "Instalar".';
/** En iPhone no hay botón que lo haga: es siempre a mano, desde Compartir. */
export const ADD_TO_HOME_HINT_IOS =
  'Para tenerla a mano: tocá Compartir y después "Agregar a inicio".';

export function isRunningAsInstalledPwa(
  win: Window = typeof window !== 'undefined'
    ? window
    : (undefined as unknown as Window),
): boolean {
  if (!win) return false;
  try {
    if (win.matchMedia('(display-mode: standalone)').matches) return true;
  } catch {
    /* matchMedia may throw in odd environments */
  }
  const nav = win.navigator as Navigator & { standalone?: boolean };
  return Boolean(nav.standalone);
}

/**
 * Captures beforeinstallprompt when available and exposes a small install UX.
 * No service worker required — browsers may still fire the event with a manifest.
 */
export function useAddToHome(): AddToHomeState {
  const deferred = useSyncExternalStore(subscribeToInstallPrompt, getInstallPrompt);
  const justInstalled = useSyncExternalStore(
    subscribeToInstallPrompt,
    wasJustInstalled,
  );
  const [isStandalone, setIsStandalone] = useState(() => isRunningAsInstalledPwa());
  const isInstalled = isStandalone || justInstalled;

  useEffect(() => {
    setIsStandalone(isRunningAsInstalledPwa());

    const syncInstalled = () => setIsStandalone(isRunningAsInstalledPwa());

    let mq: MediaQueryList | null = null;
    try {
      mq = window.matchMedia('(display-mode: standalone)');
      mq.addEventListener?.('change', syncInstalled);
    } catch {
      mq = null;
    }

    return () => {
      mq?.removeEventListener?.('change', syncInstalled);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferred) return false;
    try {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      const accepted = choice.outcome === 'accepted';
      if (accepted) setJustInstalled(true);
      else setInstallPrompt(null);
      return accepted;
    } catch {
      setInstallPrompt(null);
      return false;
    }
  }, [deferred]);

  const canPrompt = !isInstalled && deferred !== null;
  // Adentro de otra app ese menú no existe.
  const hint =
    !isInstalled && !canPrompt && !isInAppBrowser()
      ? /iPhone|iPad/.test(navigator.userAgent)
        ? ADD_TO_HOME_HINT_IOS
        : ADD_TO_HOME_HINT
      : null;

  return { canPrompt, isInstalled, promptInstall, hint };
}
