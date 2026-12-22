// Nivela las tomas elegidas con la misma función que usa el servicio (npm run build antes).
// Uso: node scripts/finish-phrases.mjs <carpeta-elegidas> <salida>
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { levelPcm16 } from '../dist/level.js';
import { wrapPcm16MonoToWav } from '../dist/wav.js';

const [source, target] = process.argv.slice(2);
mkdirSync(target, { recursive: true });
const files = readdirSync(source).filter((name) => /^[0-9a-f]{32}\.wav$/.test(name));
for (const name of files) {
  const wav = readFileSync(join(source, name));
  const data = wav.indexOf('data', 12, 'ascii');
  const pcm = wav.subarray(data + 8, data + 8 + wav.readUInt32LE(data + 4));
  const rate = wav.readUInt32LE(24);
  writeFileSync(join(target, name), wrapPcm16MonoToWav(levelPcm16(pcm, rate), rate));
}
console.log(`${files.length} frases niveladas`);
