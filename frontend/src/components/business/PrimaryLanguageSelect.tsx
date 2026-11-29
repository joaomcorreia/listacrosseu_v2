'use client';

import { SPOKEN_LANGUAGES } from '@/lib/spokenLanguages';
import { getRegistrationFormCopy } from '@/i18n/registration-form-copy';

const PRIMARY_LANGUAGE_CODES = new Set(['en', 'pt', 'nl', 'fr', 'de', 'es']);

export default function PrimaryLanguageSelect({ value, onChange, lang = 'en', className = '' }: { value: string; onChange: (value: string) => void; lang?: string; className?: string }) {
  const copy = getRegistrationFormCopy(lang);
  const languages = SPOKEN_LANGUAGES.filter((language) => PRIMARY_LANGUAGE_CODES.has(language.code));
  return <label className={`block text-sm font-bold ${className}`}>
    {copy.primaryLanguage || 'Primary language'}
    <select required value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100">
      <option value="">{copy.chooseMainLanguage || 'Choose the main language'}</option>
      {languages.map((language) => <option key={language.code} value={language.code}>{language.name}</option>)}
    </select>
    <span className="mt-1 block text-xs font-normal text-slate-600">{copy.primaryLanguageHelp || 'The main language of your business page. You can add more languages later.'}</span>
  </label>;
}
