import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AppErrorBoundary } from '../components/AppErrorBoundary';
import { COUNTER_CONSENT_KEY } from '../lib/anonymousCounter';
import { RETURN_VISITS_KEY } from '../lib/returnVisits';
import { ContextStep } from '../components/ContextStep';
import type { SessionApi } from '../hooks/useSession';
import { MAX_IMPORT_FILE_BYTES, parseImportedContent } from '../lib/contextSources';
import {
  clearPreferences,
  loadPreferences,
  PREFERENCES_KEY,
  savePreferences,
} from '../lib/preferencesStorage';
import { generateScript, validateScriptQuality } from '../lib/scriptEngine';
import { createBlankCheckIn, createInitialSession } from '../lib/session';
import { ensureLocalStorage } from '../lib/storageFallback';
import type { CheckInData, Duration, VoiceVariant } from '../types';

afterEach(() => {
  cleanup();
  clearPreferences();
  vi.restoreAllMocks();
});

describe('almacenamiento del navegador', () => {
  it('usa la memoria de la pestaña si el navegador lo bloquea', () => {
    const scope = {} as Window;
    Object.defineProperty(scope, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('denied', 'SecurityError');
      },
    });
    expect(ensureLocalStorage(scope)).toBe(true);
    scope.localStorage.setItem('a', '1');
    expect(scope.localStorage.getItem('a')).toBe('1');
    scope.localStorage.removeItem('a');
    expect(scope.localStorage.getItem('a')).toBeNull();
  });

  it('no toca un almacenamiento que funciona', () => {
    const storage = {} as Storage;
    const scope = { localStorage: storage } as Window;
    expect(ensureLocalStorage(scope)).toBe(false);
    expect(scope.localStorage).toBe(storage);
  });

  it('guardar preferencias sin espacio no rompe la sesión', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(() =>
      savePreferences({ duration: 3, voiceVariant: 'es-AR', style: '' }),
    ).not.toThrow();
  });

  it.each([
    'null',
    '7',
    '{"duration":7,"voiceVariant":"es-AR"}',
    '{"duration":5,"voiceVariant":"toString"}',
  ])('ignora preferencias dañadas: %s', (raw) => {
    localStorage.setItem(PREFERENCES_KEY, raw);
    expect(loadPreferences()).toBeNull();
  });

  it('descarta sólo un estilo que ya no existe', () => {
    localStorage.setItem(
      PREFERENCES_KEY,
      '{"duration":3,"voiceVariant":"leonardo","style":"viejo"}',
    );
    expect(loadPreferences()).toEqual({
      duration: 3,
      voiceVariant: 'leonardo',
      style: '',
    });
  });
});

describe('temas a evitar', () => {
  const cases = ['ojos', 'atención', 'podés', 'puedes', 'momento'].flatMap((topic) =>
    ([1, 3, 5, 10] as Duration[]).flatMap((duration) =>
      (['es-AR', 'es-neutro'] as VoiceVariant[]).map(
        (voice) => [topic, duration, voice] as const,
      ),
    ),
  );

  it.each(cases)('«%s» en %i min (%s) conserva la opción de parar', (...args) => {
    const [avoidTopics, duration, voiceVariant] = args;
    const checkIn: CheckInData = {
      ...createBlankCheckIn(),
      moment: 'ahora',
      intention: 'calmar-ritmo',
      experience: 'primera-vez',
      style: 'respiracion-natural',
      avoidTopics,
      duration,
      voiceVariant,
    };
    const script = generateScript(checkIn, new Set(), { sessionProcessing: true });
    expect(validateScriptQuality(script, { checkIn }).issues).toEqual([]);
  });
});

describe('archivos importados', () => {
  it('lee .JSON en mayúsculas como JSON', () => {
    expect(parseImportedContent('[{"text":"hola"}]', 'Notas.JSON')[0].content).toBe(
      'hola',
    );
  });

  it('avisa y no lee un archivo enorme', () => {
    const read = vi.spyOn(FileReader.prototype, 'readAsText');
    const updateContextSources = vi.fn();
    render(
      <ContextStep
        sessionApi={
          {
            session: createInitialSession(),
            updateContextSources,
          } as unknown as SessionApi
        }
      />,
    );
    const file = new File(['x'], 'enorme.txt');
    Object.defineProperty(file, 'size', { value: MAX_IMPORT_FILE_BYTES + 1 });
    fireEvent.change(screen.getByLabelText(/elegir un archivo/i), {
      target: { files: [file] },
    });
    expect(screen.getByText(/más de 5 MB/i)).toBeInTheDocument();
    expect(read).not.toHaveBeenCalled();
    expect(updateContextSources).not.toHaveBeenCalled();
  });
});

describe('AppErrorBoundary', () => {
  it('muestra una salida en vez de la pantalla en blanco', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Broken = () => {
      throw new Error('boom');
    };
    render(
      <AppErrorBoundary>
        <Broken />
      </AppErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/algo falló/i);
    expect(screen.getByRole('button', { name: /volver a abrir/i })).toBeEnabled();
    expect(screen.queryByText(/boom/)).not.toBeInTheDocument();

    // Empezar de cero también retira el permiso del contador.
    localStorage.setItem(COUNTER_CONSENT_KEY, '1');
    localStorage.setItem(RETURN_VISITS_KEY, '{}');
    fireEvent.click(screen.getByRole('button', { name: /borrar lo guardado/i }));
    expect(localStorage.getItem(COUNTER_CONSENT_KEY)).toBeNull();
    expect(localStorage.getItem(RETURN_VISITS_KEY)).toBeNull();
  });
});
