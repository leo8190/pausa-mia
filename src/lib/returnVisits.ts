/**
 * Fechas mínimas para saber, en este dispositivo, si alguien volvió a escuchar otro
 * día de la misma semana. Guarda sólo días (AAAA-MM-DD): ni respuestas ni códigos.
 * Nada sale de acá; el contador anónimo suma 1 sólo si la persona dio permiso.
 */
export const RETURN_VISITS_KEY = 'mam-return-visits';

const WINDOW_DAYS = 7;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

interface ReturnVisits {
  /** Último día con audio reproducido. */
  lastDay?: string;
  /** Día en que se detectó un regreso que todavía no se sumó. */
  returnedOn?: string;
  /** Último día en que se sumó un regreso, para no contar dos veces por semana. */
  countedOn?: string;
}

function toDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

function load(): ReturnVisits {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RETURN_VISITS_KEY) ?? '{}');
    if (typeof parsed !== 'object' || parsed === null) return {};
    const source = parsed as Record<string, unknown>;
    const day = (key: keyof ReturnVisits) => {
      const value = source[key];
      return typeof value === 'string' &&
        DAY_PATTERN.test(value) &&
        !Number.isNaN(Date.parse(value))
        ? value
        : undefined;
    };
    return {
      lastDay: day('lastDay'),
      returnedOn: day('returnedOn'),
      countedOn: day('countedOn'),
    };
  } catch {
    return {};
  }
}

function save(visits: ReturnVisits): void {
  try {
    localStorage.setItem(RETURN_VISITS_KEY, JSON.stringify(visits));
  } catch {
    // Sin espacio o en modo privado: la meditación sigue igual.
  }
}

/** Registrar que hoy sonó una pausa. */
export function noteListening(now = new Date()): void {
  const today = toDay(now);
  const visits = load();
  if (visits.lastDay === today) return;
  const sinceLast = visits.lastDay ? daysBetween(visits.lastDay, today) : 0;
  const sinceCounted = visits.countedOn
    ? daysBetween(visits.countedOn, today)
    : WINDOW_DAYS;
  const returned =
    sinceLast >= 1 && sinceLast <= WINDOW_DAYS && sinceCounted >= WINDOW_DAYS;
  save({
    lastDay: today,
    returnedOn: returned ? today : undefined,
    countedOn: visits.countedOn,
  });
}

/** Devuelve true una sola vez por regreso; quien llama es responsable de sumarlo. */
export function takeReturn(now = new Date()): boolean {
  const today = toDay(now);
  const visits = load();
  if (visits.returnedOn !== today) return false;
  save({ lastDay: visits.lastDay, countedOn: today });
  return true;
}

export function clearReturnVisits(): void {
  try {
    localStorage.removeItem(RETURN_VISITS_KEY);
  } catch {
    // Almacenamiento bloqueado: no hay nada guardado para borrar.
  }
}
