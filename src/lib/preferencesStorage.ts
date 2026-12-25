import type { Duration, MeditationStyle, VoiceVariant } from '../types';
import { STYLE_LABELS, VOICE_LABELS } from '../types';

const DURATIONS: readonly Duration[] = [1, 3, 5, 10];

/** Clave única de preferencias no sensibles en localStorage. */
export const PREFERENCES_KEY = 'mam-saved-preferences';

/** Solo se guardan variante, duración y estilo. Nunca diario, situación ni estado. */
export interface SavedPreferences {
  duration: Duration;
  voiceVariant: VoiceVariant;
  style: MeditationStyle | '';
}

export function savePreferences(prefs: SavedPreferences): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(prefs));
  } catch {
    // Sin espacio o modo privado: la meditación sigue, sin recordar preferencias.
  }
}

export function loadPreferences(): SavedPreferences | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PREFERENCES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedPreferences;
    // Un valor desconocido (versión vieja o dato dañado) dejaba la app en blanco.
    if (
      !DURATIONS.includes(parsed.duration) ||
      !Object.hasOwn(VOICE_LABELS, parsed.voiceVariant)
    ) {
      return null;
    }
    return {
      duration: parsed.duration,
      voiceVariant: parsed.voiceVariant,
      style: Object.hasOwn(STYLE_LABELS, parsed.style) ? parsed.style : '',
    };
  } catch {
    return null;
  }
}

export function clearPreferences(): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(PREFERENCES_KEY);
}

export function hasStoredPreferences(): boolean {
  return loadPreferences() !== null;
}
