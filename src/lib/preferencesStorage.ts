import type { Duration, MeditationStyle, VoiceVariant } from '../types';
import { STYLE_LABELS, VOICE_LABELS } from '../types';

/** Clave única de preferencias no sensibles en localStorage. */
export const PREFERENCES_KEY = 'mam-saved-preferences';

const DURATIONS: readonly unknown[] = [1, 3, 5, 10] satisfies Duration[];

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
    // Sin espacio o modo privado: la sesión sigue sin guardar preferencias.
  }
}

export function loadPreferences(): SavedPreferences | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PREFERENCES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPreferences> | null;
    // Un valor viejo o dañado no debe llegar al generador del guion.
    if (
      !parsed ||
      !DURATIONS.includes(parsed.duration) ||
      !Object.keys(VOICE_LABELS).includes(String(parsed.voiceVariant))
    ) {
      return null;
    }
    return {
      duration: parsed.duration as Duration,
      voiceVariant: parsed.voiceVariant as VoiceVariant,
      style: Object.keys(STYLE_LABELS).includes(String(parsed.style))
        ? (parsed.style as MeditationStyle)
        : '',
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
