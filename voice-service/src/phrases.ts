import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export type RecordedVoice = 'es-AR' | 'leonardo';

const EXTENSION: Record<RecordedVoice, 'wav' | 'mp3'> = {
  'es-AR': 'wav',
  leonardo: 'mp3',
};

/** El archivo se nombra por la huella de la frase: el texto nunca forma la ruta. */
export function phraseKey(text: string): string {
  return createHash('sha256')
    .update(text.normalize('NFC').trim())
    .digest('hex')
    .slice(0, 32);
}

function looksComplete(bytes: Buffer, voice: RecordedVoice): boolean {
  if (voice === 'es-AR') {
    return (
      bytes.length > 44 &&
      bytes.toString('ascii', 0, 4) === 'RIFF' &&
      bytes.readUInt32LE(4) + 8 === bytes.length
    );
  }
  return (
    bytes.length > 1024 &&
    (bytes.toString('ascii', 0, 3) === 'ID3' ||
      (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0))
  );
}

/**
 * Grabación ya revisada de una frase fija del guion, o `null` si hay que
 * generarla. Sólo lee: el servicio nunca guarda textos ni audios de una sesión.
 */
export async function readRecordedPhrase(
  dir: string | undefined,
  voice: RecordedVoice,
  text: string,
): Promise<Buffer | null> {
  if (!dir) return null;
  try {
    const bytes = await readFile(
      join(dir, voice, `${phraseKey(text)}.${EXTENSION[voice]}`),
    );
    return looksComplete(bytes, voice) ? bytes : null;
  } catch {
    return null;
  }
}
