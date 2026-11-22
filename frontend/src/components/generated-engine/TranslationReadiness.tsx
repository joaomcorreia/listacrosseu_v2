import type { Website } from './model';
import { LANGUAGE_NAMES } from './languages';
import { translationStatus, translationTargets } from './translation';

export default function TranslationReadiness({site}:{site:Website}) {
  const targets = translationTargets(site);
  return <section className="ge-editor-block" aria-label="Translation readiness"><h2>Your translations</h2>
    <p>Source: {LANGUAGE_NAMES[site.languages.primary]}. Website languages are independent of spoken languages.</p>
    {site.languages.enabled.filter(lang => lang !== site.languages.primary).map(lang => {
      const counts = targets.reduce<Record<string, number>>((result, target) => {const status = translationStatus(site, lang, target); result[status] = (result[status] || 0) + 1; return result;}, {});
      return <p key={lang}>{LANGUAGE_NAMES[lang]}: {Object.entries(counts).map(([status, count]) => `${count} ${status.toLowerCase()}`).join('; ') || 'No source text'}</p>;
    })}<p>Select an editing language to review or edit its text. Blank translations use the source. Translate missing text never replaces existing translations.</p>
  </section>;
}
