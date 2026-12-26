/**
 * Navegadores que Instagram, Facebook y otras apps abren adentro suyo. No bajan archivos
 * armados en la página ni agregan a inicio, así que ahí el recordatorio no funciona.
 * Resultados por app: https://github.com/shalanah/inapp-debugger
 *
 * El navegador se mira en el dispositivo; no se guarda ni se envía.
 */
const NAMED_APPS =
  /Instagram|FBAN|FBAV|FB_IAB|Barcelona|musical_ly|BytedanceWebview|TikTok|Snapchat|LinkedInApp|Twitter for|MicroMessenger|\bLine\//i;
const ANDROID_WEBVIEW = /Android.*; wv\)/;
/** Acá el enlace que abre el navegador falla o deja la página en error. */
const NO_ESCAPE = /musical_ly|BytedanceWebview|TikTok|MicroMessenger/i;

export function isInAppBrowser(userAgent = navigator.userAgent): boolean {
  return NAMED_APPS.test(userAgent) || ANDROID_WEBVIEW.test(userAgent);
}

/** Enlace de Android que abre el navegador de la persona; null si ahí no se puede. */
export function openInBrowserUrl(
  url: string,
  userAgent = navigator.userAgent,
): string | null {
  if (!/Android/.test(userAgent) || !isInAppBrowser(userAgent)) return null;
  if (NO_ESCAPE.test(userAgent)) return null;
  return `${url.replace(/^https:/, 'intent:')}#Intent;scheme=https;end`;
}
