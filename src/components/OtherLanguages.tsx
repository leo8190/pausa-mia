import { useState } from 'react';
import { LANGUAGES, languageToOffer } from '../lib/languages';

const pageUrl = (path: string) => `${import.meta.env.BASE_URL}${path}/`;

/** Para quien tiene el navegador en otro idioma. No lo lleva solo: puede querer español. */
export function LanguageInvite() {
  const [language] = useState(() => languageToOffer());
  if (!language) return null;
  const { path, lang, dir, pageName } = language;
  return (
    <p className="language-invite" lang={lang} dir={dir}>
      <a href={pageUrl(path)} hrefLang={lang}>
        {pageName}
      </a>
    </p>
  );
}

export function OtherLanguages() {
  return (
    <details className="collapsible-details welcome-languages">
      <summary>
        Otros idiomas · <span lang="en">Other languages</span>
      </summary>
      <p>
        {LANGUAGES.map(({ path, lang, dir, name }) => (
          <a key={path} href={pageUrl(path)} hrefLang={lang} lang={lang} dir={dir}>
            {name}
          </a>
        ))}
      </p>
    </details>
  );
}
