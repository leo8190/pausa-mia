/**
 * Abre las páginas de los otros idiomas en navegadores con voces de verdad (una Mac) y
 * comprueba que cada frase se diga. Lo corre .github/workflows/voces.yml.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { chromium, webkit } from 'playwright';

const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
const server = createServer((request, response) => {
  const path = `public${request.url.replace(/\/$/, '/index.html')}`;
  try {
    const body = readFileSync(path);
    response.setHeader('Content-Type', TYPES[path.split('.').pop()] ?? 'image/svg+xml');
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
}).listen(0);
const site = `http://localhost:${server.address().port}`;
const languages = readdirSync('idiomas/textos').map((file) =>
  file.replace('.json', ''),
);

/** Anota lo que hace cada frase, sin tocar el reproductor. */
function listen() {
  window.said = [];
  const speak = speechSynthesis.speak.bind(speechSynthesis);
  speechSynthesis.speak = (utterance) => {
    const asked = Date.now();
    const note = { voice: utterance.voice.name, lang: utterance.voice.lang };
    window.said.push(note);
    for (const type of ['start', 'end', 'error'])
      utterance.addEventListener(type, () => (note[type] = Date.now() - asked));
    speak(utterance);
  };
}

const spoken = ({ start, end, error }) =>
  error === undefined && start !== undefined && end - start > 500;
let failed = false;

async function tryBrowser(name, launch) {
  const browser = await launch();
  const page = await browser.newPage();
  await page.addInitScript(listen);
  const state = () =>
    page.evaluate(() => ({
      said: window.said,
      reading: !document.getElementById('no-voice').hidden,
      finished: !document.getElementById('finished').hidden,
    }));

  for (const language of languages) {
    await page.goto(`${site}/${language}/`);
    await page.click('[data-pause="one"]');
    await page
      .waitForFunction(
        () =>
          !document.getElementById('no-voice').hidden ||
          window.said[0]?.end !== undefined,
        null,
        { timeout: 25_000 },
      )
      .catch(() => {});
    const { said, reading } = await state();
    const result = said[0] ? (spoken(said[0]) ? 'habla' : 'NO HABLA') : 'se lee';
    if (said[0] ? !spoken(said[0]) : !reading) failed = true;
    console.log(name, language, result, JSON.stringify(said[0] ?? {}));
    await page.click('#end');
  }

  await page.goto(`${site}/en/`);
  const from = Date.now();
  await page.click('[data-pause="one"]');
  await page.waitForSelector('#finished:not([hidden])', { timeout: 90_000 });
  const seconds = (Date.now() - from) / 1000;
  const { said } = await state();
  const whole = said.length === 5 && said.every(spoken) && Math.abs(seconds - 60) < 4;
  if (!whole) failed = true;
  console.log(name, 'pausa de 1 min:', seconds, 's', whole ? 'bien' : 'MAL', said);
  await browser.close();
}

await Promise.all([
  tryBrowser('Chrome', () => chromium.launch({ channel: 'chrome', headless: false })),
  tryBrowser('Safari (WebKit)', () => webkit.launch({ headless: false })),
]);
server.close();
process.exitCode = failed ? 1 : 0;
