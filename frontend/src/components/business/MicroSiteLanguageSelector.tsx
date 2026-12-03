'use client';

import { getMicroSiteUiCopy, useTranslations } from '@/i18n/translations';
import { SUPPORTED_LANGS } from '@/lib/lang';
import LanguageFlag from '@/components/LanguageFlag';

export default function MicroSiteLanguageSelector({
  lang,
  primary,
  ready,
  onChange,
}: {
  lang: string;
  primary?: string;
  ready?: string[];
  onChange: (language: string) => void;
}) {
  const t = useTranslations(lang);
  const ui = getMicroSiteUiCopy(lang);
  const readyLanguages = new Set((ready || []).filter((code) => SUPPORTED_LANGS.includes(code as typeof SUPPORTED_LANGS[number])));
  const available = new Set([primary, ...readyLanguages].filter((value): value is string => Boolean(value)));
  const translatedLanguages = [...readyLanguages].filter((code) => code !== primary && SUPPORTED_LANGS.includes(code as typeof SUPPORTED_LANGS[number]));
  // The original content language is always the source, not a translation.
  // A public switcher is useful only when at least one current published
  // translation is available alongside that source.
  if (!primary || !SUPPORTED_LANGS.includes(primary as typeof SUPPORTED_LANGS[number]) || !translatedLanguages.length) return null;
  const languages = [
    ...(primary && SUPPORTED_LANGS.includes(primary as typeof SUPPORTED_LANGS[number]) ? [primary as typeof SUPPORTED_LANGS[number]] : []),
    ...SUPPORTED_LANGS.filter((code) => available.has(code) && code !== primary),
  ];
  if (languages.length < 2) return null;
  const activeLanguage = available.has(lang) ? lang : primary;

  return <label className="inline-flex shrink-0 items-center gap-2 rounded-md border border-current/25 bg-black/20 px-2 py-1 text-xs font-semibold text-inherit">
    <span className="sr-only">{ui.languageSwitcher}</span>
    <LanguageFlag code={activeLanguage} className="h-[18px] w-6" />
    <select
      aria-label={ui.languageSwitcher}
      value={available.has(lang) ? lang : primary}
      onChange={(event) => onChange(event.target.value)}
      className="max-w-32 bg-transparent text-inherit outline-none focus-visible:ring-2 focus-visible:ring-current sm:max-w-40"
    >
      {languages.map((code) => <option key={code} value={code} className="text-slate-900">{t.language.options[code] || code.toUpperCase()}</option>)}
    </select>
  </label>;
}
