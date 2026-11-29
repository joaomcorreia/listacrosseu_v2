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
  const available = new Set([primary, ...(ready || [])].filter((value): value is string => Boolean(value)));
  const languages = [
    ...(primary && SUPPORTED_LANGS.includes(primary as typeof SUPPORTED_LANGS[number]) ? [primary as typeof SUPPORTED_LANGS[number]] : []),
    ...SUPPORTED_LANGS.filter((code) => available.has(code) && code !== primary),
  ];
  if (!languages.length) return null;

  return <label className="inline-flex shrink-0 items-center gap-2 rounded-md border border-current/25 bg-black/20 px-2 py-1 text-xs font-semibold text-inherit">
    <span className="sr-only">{ui.languageSwitcher}</span>
    <LanguageFlag code={lang} className="h-[18px] w-6" />
    <select
      aria-label={ui.languageSwitcher}
      value={lang}
      onChange={(event) => onChange(event.target.value)}
      className="max-w-32 bg-transparent text-inherit outline-none focus-visible:ring-2 focus-visible:ring-current sm:max-w-40"
    >
      {languages.map((code) => <option key={code} value={code} className="text-slate-900">{t.language.options[code] || code.toUpperCase()}</option>)}
    </select>
  </label>;
}
