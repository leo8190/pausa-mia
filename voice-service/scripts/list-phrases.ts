// Junta todas las frases fijas que puede decir el guion local y las escribe como
// { huella: texto }. Deja afuera la única que lleva el nombre de la persona.
// Uso, desde la raíz: npx vite-node voice-service/scripts/list-phrases.ts <salida.json>
import { writeFileSync } from 'node:fs';
import { generateScript } from '../../src/lib/scriptEngine.ts';
import type { CheckInData } from '../../src/types';
import { phraseKey } from '../src/phrases.ts';

const NAME = 'Zoe';
const options = {
  moment: ['ahora', 'antes-de-dormir', 'al-despertar', 'pausa-laboral', ''],
  perceivedState: [
    'tranquilo',
    'acelerado',
    'disperso',
    'cansado',
    'sensible',
    'otro',
    '',
  ],
  intention: [
    'calmar-ritmo',
    'concentrarse',
    'descansar',
    'aceptar-emocion',
    'volver-al-cuerpo',
    'con-el-futuro',
    '',
  ],
  experience: ['primera-vez', 'basica', 'habitual', ''],
  style: [
    'respiracion-natural',
    'recorrido-corporal',
    'atencion-abierta',
    'autocompasion',
    '',
  ],
  duration: [1, 3, 5, 10],
  recentSituation: ['', 'x', 'yy'],
};

// La app la pide antes de empezar, para despertar el servicio.
const phrases = new Set(['Hola. Esta es una pausa argentina.']);

function visit(answers: Record<string, unknown>, pending: [string, unknown[]][]): void {
  const [next, ...rest] = pending;
  if (next) {
    for (const value of next[1]) visit({ ...answers, [next[0]]: value }, rest);
    return;
  }
  const script = generateScript(
    {
      ...answers,
      name: answers.recentSituation === 'x' ? NAME : '',
      perceivedStateOther: '',
      avoidTopics: '',
      voiceVariant: 'es-AR',
    } as unknown as CheckInData,
    new Set(),
    { sessionProcessing: true },
  );
  for (const { text } of script.segments)
    if (!text.includes(NAME)) phrases.add(text.normalize('NFC').trim());
}

visit({}, Object.entries(options));
writeFileSync(
  process.argv[2],
  `${JSON.stringify(Object.fromEntries([...phrases].map((text) => [phraseKey(text), text])), null, 1)}\n`,
);
console.log(
  `${phrases.size} frases, ${[...phrases].reduce((sum, text) => sum + text.length, 0)} caracteres`,
);
