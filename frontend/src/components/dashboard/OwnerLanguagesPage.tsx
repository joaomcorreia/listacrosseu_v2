'use client';

import { PUBLIC_API_BASE_URL } from '@/lib/env.public';
import ContentTranslationControls from './ContentTranslationControls';
import type { DashboardBusiness } from './DashboardPageClient';

type Props = {
  business: DashboardBusiness;
  lang: string;
  csrfToken: () => string;
  onSourceSaved: (language: string) => void;
};

export default function OwnerLanguagesPage({ business, lang, csrfToken, onSourceSaved }: Props) {
  async function save(body: Record<string, string>) {
    const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${business.id}/content-translations/`, {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken() },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(typeof data.detail === 'string' ? data.detail : 'Translation changes could not be saved.');
    }
  }

  return <section className="mx-auto w-full min-w-0 max-w-6xl rounded-2xl border bg-white p-4 shadow-sm sm:p-7">
    <header className="mb-6">
      <p className="break-words text-sm font-bold text-blue-800">{business.name}</p>
      <h1 className="text-2xl font-black">MicroSite translations</h1>
      <p className="mt-2 text-sm text-slate-700">Manage the original language and up to two additional languages. Save translations manually, then publish from the MicroSite editor.</p>
      <a className="inline-flex min-h-11 items-center font-bold text-blue-800 underline" href={`/${lang}/dashboard?business=${business.id}&section=claimed-listing`}>Back to MicroSite editor</a>
    </header>
    <ContentTranslationControls view="page" businessId={business.id} sourceLanguage={business.source_content_language || 'auto'}
      uiLang={lang} dirty={false} refreshKey={0} csrfToken={csrfToken}
      onSourceChange={async (language, revision) => {
        await save({ action: 'set_source_language', language, revision });
        onSourceSaved(language);
      }}
      onOwnerTranslationSave={(edit, revision) => save({ action: 'edit', ...edit, revision })} />
  </section>;
}
