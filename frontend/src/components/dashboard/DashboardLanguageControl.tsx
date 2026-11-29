'use client';

const DASHBOARD_LANGUAGE_COOKIE = 'listacross_dashboard_language';
import { SUPPORTED_LANGS, normalizeLang } from '@/lib/lang';
import { useRouter } from 'next/navigation';
import { getDashboardUiCopy } from '@/i18n/translations';

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English', nl: 'Nederlands', pt: 'Português', fr: 'Français', de: 'Deutsch', es: 'Español',
};

export default function DashboardLanguageControl({ lang }: { lang: string }) {
  const router = useRouter();
  const current = normalizeLang(lang);
  const copy = getDashboardUiCopy(current);
  function chooseLanguage(value: string) {
    const next = normalizeLang(value);
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${DASHBOARD_LANGUAGE_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    const query = window.location.search;
    const hash = window.location.hash;
    router.push(`/${next}/dashboard${query}${hash}`);
  }

  return <label className="mt-8 block border-t border-white/10 pt-4 text-xs font-semibold text-slate-300">
    <span className="mb-2 block">{copy.dashboardLanguage || 'Dashboard language'}</span>
    <select data-testid="dashboard-language" aria-label="Dashboard language" value={current} onChange={(event) => chooseLanguage(event.target.value)} className="w-full rounded border border-slate-600 bg-neutral-800 px-2 py-2 text-sm text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400">
      {SUPPORTED_LANGS.map((code) => <option key={code} value={code}>{LANGUAGE_NAMES[code]}</option>)}
    </select>
  </label>;
}
