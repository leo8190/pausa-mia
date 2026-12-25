export type ContextSourceType =
  'manual-diary' | 'import-text' | 'import-json' | 'other';

export const CONTEXT_SOURCE_MAX_LENGTH = 500;
/** Máximo de archivos locales leídos en una misma selección o soltada. */
export const MAX_IMPORT_FILES = 10;
/** Un archivo más grande puede congelar el teléfono; igual se usan 500 caracteres. */
export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
/** Máximo de entradas extraídas por archivo (JSON/CSV). */
const MAX_ENTRIES_PER_FILE = 10;

export function isCsvFilename(filename: string): boolean {
  return filename.toLowerCase().endsWith('.csv');
}

export function limitImportFiles(files: ArrayLike<File>): {
  files: File[];
  truncated: boolean;
} {
  const list = Array.from(files);
  return {
    files: list.slice(0, MAX_IMPORT_FILES),
    truncated: list.length > MAX_IMPORT_FILES,
  };
}

/**
 * Parte una línea CSV respetando comillas. No envía nada: sólo interpreta texto
 * que la persona eligió en su dispositivo.
 */
export function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function looksLikeCsvHeader(cells: string[]): boolean {
  if (cells.length < 2) return false;
  return cells.every(
    (cell) =>
      cell.length > 0 && cell.length < 40 && /^[\w ./()#\-áéíóúñ]+$/i.test(cell),
  );
}

/**
 * Convierte un CSV en filas de texto. Omite la primera línea si parece encabezado.
 */
export function parseCsvRows(text: string): string[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return [];

  const firstCells = parseCsvLine(lines[0]);
  const dataLines =
    looksLikeCsvHeader(firstCells) && lines.length > 1 ? lines.slice(1) : lines;

  return dataLines
    .slice(0, MAX_ENTRIES_PER_FILE)
    .map((line) =>
      parseCsvLine(line)
        .filter((cell) => cell.length > 0)
        .join(' — '),
    )
    .filter((row) => row.trim().length > 0);
}

export interface ContextSource {
  id: string;
  type: ContextSourceType;
  label: string;
  date?: string;
  content: string;
  selected: boolean;
}

export function createContextSource(
  type: ContextSourceType,
  label: string,
  content: string,
  options?: { date?: string; selected?: boolean },
): ContextSource {
  return {
    id: `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    label,
    date: options?.date,
    content: content.slice(0, CONTEXT_SOURCE_MAX_LENGTH),
    selected: options?.selected ?? true,
  };
}

export function getDiaryDateLabel(offset: 0 | 1 | 2): string {
  const date = new Date();
  date.setDate(date.getDate() - offset);
  return date.toISOString().slice(0, 10);
}

export function getDiaryDisplayLabel(offset: 0 | 1 | 2): string {
  const labels = ['Hoy', 'Ayer', 'Anteayer'] as const;
  return labels[offset];
}

export function createManualDiarySources(): ContextSource[] {
  return ([0, 1, 2] as const).map((offset) =>
    createContextSource(
      'manual-diary',
      `Diario manual — ${getDiaryDisplayLabel(offset)}`,
      '',
      { date: getDiaryDateLabel(offset), selected: false },
    ),
  );
}

export function parseImportedContent(text: string, filename: string): ContextSource[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const isJson = filename.toLowerCase().endsWith('.json');
  if (isJson) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        return parsed
          .slice(0, MAX_ENTRIES_PER_FILE)
          .map((item, i) => {
            const content =
              typeof item === 'string'
                ? item
                : typeof item === 'object' && item !== null && 'text' in item
                  ? String((item as { text: unknown }).text)
                  : JSON.stringify(item);
            return createContextSource(
              'import-json',
              `Importación JSON — entrada ${i + 1}`,
              content,
            );
          })
          .filter((s) => s.content.trim().length > 0);
      }
      return [
        createContextSource('import-json', `Importación JSON — ${filename}`, trimmed),
      ];
    } catch {
      return [createContextSource('import-text', `Importación — ${filename}`, trimmed)];
    }
  }

  if (isCsvFilename(filename)) {
    return parseCsvRows(trimmed)
      .map((row, i) =>
        createContextSource('import-text', `Importación CSV — fila ${i + 1}`, row),
      )
      .filter((s) => s.content.trim().length > 0);
  }

  return [createContextSource('import-text', `Importación — ${filename}`, trimmed)];
}

export function getSelectedContextSources(sources: ContextSource[]): ContextSource[] {
  return sources.filter((s) => s.selected && s.content.trim().length > 0);
}
