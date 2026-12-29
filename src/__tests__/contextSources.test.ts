import { describe, expect, it } from 'vitest';
import {
  createManualDiarySources,
  parseImportedContent,
  CONTEXT_SOURCE_MAX_LENGTH,
  MAX_IMPORT_FILES,
  limitImportFiles,
  parseCsvRows,
} from '../lib/contextSources';

describe('contextSources', () => {
  it('creates manual diary sources for today, yesterday and day before', () => {
    const sources = createManualDiarySources();
    expect(sources).toHaveLength(3);
    expect(sources[0].label).toContain('Hoy');
    expect(sources[1].label).toContain('Ayer');
    expect(sources[2].label).toContain('Anteayer');
    expect(sources.every((s) => s.type === 'manual-diary')).toBe(true);
  });

  it('parses text import', () => {
    const sources = parseImportedContent('Entrada de diario de prueba', 'notas.txt');
    expect(sources).toHaveLength(1);
    expect(sources[0].type).toBe('import-text');
    expect(sources[0].content).toBe('Entrada de diario de prueba');
  });

  it('parses JSON array import', () => {
    const json = JSON.stringify([{ text: 'Primera entrada' }, 'Segunda entrada']);
    const sources = parseImportedContent(json, 'export.json');
    expect(sources.length).toBeGreaterThanOrEqual(2);
    expect(sources[0].type).toBe('import-json');
  });

  it('no convierte entradas JSON vacías en notas «null» ni «[object Object]»', () => {
    const json = JSON.stringify([
      null,
      { text: null },
      { text: '' },
      { text: { nota: 'dormí mal' } },
      { text: 7 },
    ]);
    expect(parseImportedContent(json, 'export.json').map((s) => s.content)).toEqual([
      '{"nota":"dormí mal"}',
      '7',
    ]);
    expect(parseImportedContent('[]', 'export.json')).toEqual([]);
  });

  it('enforces max length per source', () => {
    const long = 'a'.repeat(CONTEXT_SOURCE_MAX_LENGTH + 100);
    const sources = parseImportedContent(long, 'long.txt');
    expect(sources[0].content.length).toBeLessThanOrEqual(CONTEXT_SOURCE_MAX_LENGTH);
  });

  it('parses CSV rows while omitting a header and preserving quoted commas', () => {
    const rows = parseCsvRows('fecha,nota\n2026-08-19,"Día intenso, pero breve"');
    expect(rows).toEqual(['2026-08-19 — Día intenso, pero breve']);
  });

  it('limits local multi-file imports deterministically', () => {
    const files = Array.from({ length: MAX_IMPORT_FILES + 2 }, () => ({}) as File);
    const result = limitImportFiles(files);
    expect(result.files).toHaveLength(MAX_IMPORT_FILES);
    expect(result.truncated).toBe(true);
  });
});
