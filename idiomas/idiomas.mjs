/**
 * Páginas de una pausa en otros idiomas: /en/, /pt/, /ja/…
 * Fuente: idiomas/textos/*.json. Después de tocar un texto, desde la raíz: npm run idiomas
 *
 * No tienen ningún campo para escribir, a propósito: la detección de crisis se hizo y se
 * midió sólo en español. Antes de sumar uno hay que medirla en ese idioma.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SITE_URL = 'https://leo8190.github.io/pausa-mia/';
const DIRECTORY = 'https://findahelpline.com/';
const SITEMAP_DATE = '2026-12-29';

/**
 * Leídas el 29/12/2026 en su `source`: la web de la línea o del ministerio, y si no abría,
 * Find a Helpline (las líneas verifican ahí sus datos). No cambiar un número sin releerlo.
 * `always`: su fuente dice que atiende las 24 horas.
 */
export const LINES = {
  AU: { phone: '13 11 14', always: true, source: 'https://www.lifeline.org.au/' },
  BR: { phone: '188', always: true, source: 'https://cvv.org.br/' },
  BY: { phone: '133', always: true, source: `${DIRECTORY}countries/by` },
  IL: { phone: '1201', always: true, source: 'https://www.eran.org.il/' },
  JM: { phone: '888-639-5433', always: true, source: `${DIRECTORY}countries/jm` },
  JP: {
    phone: '0120-061-338',
    always: true,
    source: 'https://www.mhlw.go.jp/mamorouyokokoro/soudan/tel/',
  },
  KE: { phone: '+254 722 178 177', source: `${DIRECTORY}countries/ke` },
  KH: { phone: '017 222 372', source: `${DIRECTORY}countries/kh` },
  LB: { phone: '1564', always: true, source: 'https://www.embracelebanon.org/' },
  LK: { phone: '1926', always: true, source: `${DIRECTORY}countries/lk` },
  MD: { phone: '112', emergency: true, source: `${DIRECTORY}countries/md` },
  MK: { phone: '112', emergency: true, source: `${DIRECTORY}countries/mk` },
  // Atiende a todos, las 24 horas, por mensajes: su ficha no publica teléfono.
  MM: {
    service: 'Jue Jue’s Safe Space',
    always: true,
    source: `${DIRECTORY}countries/mm`,
  },
  MY: { phone: '03-7627 2929', always: true, source: 'https://befrienders.org.my/' },
  NO: {
    phone: '116 123',
    always: true,
    source: 'https://mentalhelse.no/fa-hjelp/hjelpetelefonen/',
  },
  NP: {
    phone: '1166',
    always: true,
    source:
      'https://www.who.int/southeastasia/news/feature-stories/detail/nepal-suicide-prevention-helpline',
  },
  PK: { phone: '0304 111 1741', source: `${DIRECTORY}countries/pk` },
  RS: {
    phone: '0800-300-303',
    hours: '14–23 h',
    source: 'https://www.centarsrce.org/',
  },
  SA: {
    phone: '920033360',
    source:
      'https://www.moh.gov.sa/en/ministry/information-and-services/pages/psychiatry.aspx',
  },
  SG: { phone: '1767', always: true, source: 'https://www.sos.org.sg/' },
  TH: { phone: '1323', always: true, source: 'https://dmh.go.th/' },
  TR: { phone: '112', emergency: true, source: 'https://www.112.gov.tr/' },
  US: { phone: '988', always: true, source: 'https://988lifeline.org/' },
  VN: { phone: '0865 044 400', source: `${DIRECTORY}countries/vn` },
};

/** Qué frases (por posición en `phrases`) lleva cada pausa. La primera es la principal. */
export const PAUSES = [
  { id: 'first', minutes: 3, phrases: [0, 1, 6, 2, 3, 4, 11, 15, 20, 21, 22] },
  { id: 'one', minutes: 1, phrases: [6, 2, 4, 5, 22] },
  {
    id: 'body',
    minutes: 5,
    phrases: [0, 1, 6, 7, 8, 9, 10, 11, 12, 13, 2, 4, 20, 21, 22],
  },
  {
    id: 'sleep',
    minutes: 7,
    phrases: [16, 1, 17, 7, 8, 9, 10, 11, 12, 13, 2, 3, 4, 5, 14, 15, 18, 19],
  },
];

const PLAYER_TEXTS = ['pause', 'resume', 'title', 'copied'];

export const loadLanguages = () =>
  readdirSync('idiomas/textos')
    .sort()
    .map((file) => JSON.parse(readFileSync(`idiomas/textos/${file}`, 'utf8')))
    // Inglés primero: es el que más países de las métricas comparten.
    .sort((a, b) => (b.path === 'en') - (a.path === 'en'));

const escape = (text) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const dial = (phone) => phone.replace(/[^\d+]/g, '');

export const alternates = (languages) =>
  [
    ['es', SITE_URL],
    ...languages.map(({ lang, path }) => [lang, `${SITE_URL}${path}/`]),
    ['x-default', `${SITE_URL}en/`],
  ]
    .map(([lang, url]) => {
      const line = `    <link rel="alternate" hreflang="${lang}" href="${url}" />`;
      // Prettier revisa index.html y corta a los 88.
      return line.length <= 88
        ? line
        : `    <link\n      rel="alternate"\n      hreflang="${lang}"\n      href="${url}"\n    />`;
    })
    .join('\n');

function helpLine(code, name, ui) {
  const { phone, service, always, hours, emergency, source } = LINES[code];
  const when = emergency ? ui.emergency : always ? '24/7' : (hours ?? ui.limited);
  const label = escape(name);
  const href = phone ? `tel:${dial(phone)}` : source;
  return `            <li>
              <a href="${href}">${label}: <bdi dir="ltr">${phone ?? service}</bdi></a>
              <span class="when">${escape(when)}</span>
              <a class="source" href="${source}" rel="noopener noreferrer" aria-label="${label}: ${new URL(source).hostname}">${new URL(source).hostname.replace('www.', '')}</a>
            </li>`;
}

export function renderPage(language, languages) {
  const { lang, path, dir, ui, phrases, countries } = language;
  const url = `${SITE_URL}${path}/`;
  const t = Object.fromEntries(Object.entries(ui).map(([k, v]) => [k, escape(v)]));
  const minutes = (n) => t.minutes.replace('{n}', n);
  const data = {
    lang,
    url,
    pauses: Object.fromEntries(
      PAUSES.map((pause) => [
        pause.id,
        { minutes: pause.minutes, phrases: pause.phrases.map((i) => phrases[i]) },
      ]),
    ),
    texts: Object.fromEntries(PLAYER_TEXTS.map((key) => [key, ui[key]])),
  };
  const [main, ...others] = PAUSES;
  return `<!doctype html>
<!-- Generado por idiomas/idiomas.mjs. No editar a mano: npm run idiomas -->
<html lang="${lang}" dir="${dir}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light" />
    <meta name="theme-color" content="#2f5c4f" />
    <title>${t.pageName} · Pausa Mía</title>
    <meta name="description" content="${t.description}" />
    <link rel="canonical" href="${url}" />
${alternates(languages)}
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Pausa Mía" />
    <meta property="og:title" content="${t.pageName}" />
    <meta property="og:description" content="${t.description}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${SITE_URL}icono-512.png" />
    <link rel="icon" href="../icon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="../guias.css" />
    <link rel="stylesheet" href="../idiomas/idiomas.css" />
  </head>
  <body>
    <main>
      <article class="card">
        <p class="brand"><bdi lang="es">Pausa Mía</bdi></p>
        <h1>${t.title}</h1>
        <p class="lead">${t.description}</p>

        <section id="choose">
          <button type="button" class="start" data-pause="${main.id}">
            ${t.start} · ${minutes(main.minutes)}
            <span class="start-hint">${t[main.id]}</span>
          </button>
          <div class="others">
${others
  .map(
    (
      pause,
    ) => `            <button type="button" class="other" data-pause="${pause.id}">
              ${pause.id === 'one' ? t.one : `${t[pause.id]} · ${minutes(pause.minutes)}`}
            </button>`,
  )
  .join('\n')}
          </div>
        </section>

        <section id="player" hidden>
          <p id="no-voice" class="note" role="status" hidden>${t.noVoice}</p>
          <p id="phrase" class="phrase"></p>
          <div class="track" aria-hidden="true"><div id="progress"></div></div>
          <div class="controls">
            <button type="button" id="toggle" class="start">${t.pause}</button>
            <button type="button" id="end" class="other">${t.end}</button>
          </div>
        </section>

        <section id="finished" tabindex="-1" hidden>
          <p class="phrase">${t.done}</p>
          <div id="tomorrow" hidden>
            <h2>${t.again}</h2>
            <p id="remind-hint">${t.remindHint}</p>
            <button type="button" id="remind" class="other" aria-describedby="remind-hint">${t.remind}</button>
          </div>
          <button type="button" id="share" class="other" hidden>${t.share}</button>
          <p id="share-status" class="note" role="status"></p>
        </section>

        <noscript>
          <ol>
${PAUSES[1].phrases.map((i) => `            <li>${escape(phrases[i])}</li>`).join('\n')}
          </ol>
        </noscript>

        <p class="note">${t.adult}</p>

        <section class="help" aria-labelledby="help-title">
          <h2 id="help-title">${t.helpTitle}</h2>
          <p>${t.help}</p>
          <ul>
${Object.entries(countries)
  .map(([code, name]) => helpLine(code, name, ui))
  .join('\n')}
          </ul>
          <p><a href="${DIRECTORY}" rel="noopener noreferrer">${t.otherCountry} (findahelpline.com)</a></p>
        </section>

        <p class="note">${t.voice}</p>
        <p class="note">${t.noTracking}</p>

        <footer>
          <p>
            <a href="mailto:leo@leonardoapollonio.com?subject=Pausa%20M%C3%ADa%20(${path})">${t.aiTranslated}</a>
            <a href="../privacidad/" hreflang="es">${t.privacy}</a>
          </p>
          <nav aria-labelledby="languages-title">
            <h2 id="languages-title">${t.otherLanguages}</h2>
            <p class="languages">
              <a href="../" lang="es" hreflang="es">Español</a>
${languages
  .filter((other) => other.path !== path)
  .map(
    (other) =>
      `              <a href="../${other.path}/" lang="${other.lang}" hreflang="${other.lang}" dir="${other.dir}">${escape(other.name)}</a>`,
  )
  .join('\n')}
            </p>
          </nav>
        </footer>
      </article>
    </main>
    <script type="application/json" id="pause-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
    <script src="../idiomas/pausa.js" defer></script>
  </body>
</html>
`;
}

const START = '<!-- idiomas: npm run idiomas -->';
const END = '<!-- /idiomas -->';

function replaceBlock(text, content) {
  const from = text.indexOf(START);
  const to = text.indexOf(END);
  if (from < 0 || to < from) throw new Error('Falta la marca de idiomas.');
  const indent = text.slice(text.lastIndexOf('\n', from) + 1, from);
  return `${text.slice(0, from + START.length)}\n${content}\n${indent}${text.slice(to)}`;
}

/** Todo lo que sale de los textos: ruta desde la raíz del repo → contenido. */
export function buildFiles() {
  const languages = loadLanguages();
  const read = (path) => readFileSync(path, 'utf8');
  const files = Object.fromEntries(
    languages.map((language) => [
      `public/${language.path}/index.html`,
      renderPage(language, languages),
    ]),
  );
  files['src/lib/languages.json'] = `${JSON.stringify(
    languages.map(({ lang, path, name, dir, ui }) => ({
      lang,
      path,
      name,
      dir,
      pageName: ui.pageName,
    })),
    null,
    2,
  )}\n`;
  files['index.html'] = replaceBlock(read('index.html'), alternates(languages));
  files['public/sitemap.xml'] = replaceBlock(
    read('public/sitemap.xml'),
    languages
      .map(
        ({ path }) => `  <url>
    <loc>${SITE_URL}${path}/</loc>
    <lastmod>${SITEMAP_DATE}</lastmod>
  </url>`,
      )
      .join('\n'),
  );
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = buildFiles();
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
  console.log(`${Object.keys(files).length} archivos al día.`);
}
