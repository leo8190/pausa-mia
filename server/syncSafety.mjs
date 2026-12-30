/**
 * Copia el detector de crisis de la app al servidor, para que haya una sola lista de
 * frases. La imagen del servidor no lleva `src/` ni dependencias, por eso es una copia.
 *
 *   npm run sync:safety
 *
 * server/__tests__/serverSafety.test.mjs falla si la copia quedó vieja.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const FILES = ['safetyDetector', 'safetySignals', 'safetyViolence', 'safetyIngestion'];

const HERE = dirname(fileURLToPath(import.meta.url));
const sourcePath = (name) => join(HERE, '..', 'src', 'lib', `${name}.ts`);
export const copyPath = (name) => join(HERE, 'safety', `${name}.mjs`);

/** Devuelve [nombre, código] de cada archivo, tal como debe quedar en el servidor. */
export function buildSafetyCopies() {
  return FILES.map((name) => {
    const { outputText } = ts.transpileModule(readFileSync(sourcePath(name), 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    });
    const code = outputText.replace(/from '(\.\/safety\w+)'/g, "from '$1.mjs'");
    return [
      name,
      `// Copia generada de src/lib/${name}.ts. No editar: npm run sync:safety\n${code}`,
    ];
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [name, code] of buildSafetyCopies()) writeFileSync(copyPath(name), code);
}
