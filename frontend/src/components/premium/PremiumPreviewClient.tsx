'use client';

import { useEffect, useState } from 'react';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';
import GeneratedWebsiteRenderer from './GeneratedWebsiteRenderer';
import type { GeneratedWebsiteVisualTemplateShowcase } from './generatedWebsiteShowcase';
import type { GeneratedWebsite, GeneratedWebsitePage } from './generated-page-schema';

export default function PremiumPreviewClient({ businessId, lang, activePage = 'home', visualTemplate, visualTemplateShowcase, showAllTemplates = false }: { businessId: string; lang: string; activePage?: GeneratedWebsitePage; visualTemplate?: string; visualTemplateShowcase?: GeneratedWebsiteVisualTemplateShowcase; showAllTemplates?: boolean }) {
  const [website, setWebsite] = useState<GeneratedWebsite | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${encodeURIComponent(businessId)}/website/`, { credentials: 'include' })
      .then(async (response) => { const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.detail || 'Unable to load this private preview.'); return data; })
      .then((data) => setWebsite({ business_id: Number(businessId), business_slug: data.business_slug, business_name: data.business_name, template_id: data.website?.template_id, template_variant: data.website?.template_variant, website: data.website }))
      .catch((reason: Error) => setError(reason.message));
  }, [businessId]);

  if (error) return <main className="mx-auto max-w-2xl px-5 py-20 text-center"><h1 className="text-2xl font-black text-slate-900">Private preview unavailable</h1><p className="mt-3 text-slate-600">{error}</p></main>;
  if (!website) return <main className="flex min-h-screen items-center justify-center bg-slate-100 text-slate-700">Loading private Website preview…</main>;
  return <GeneratedWebsiteRenderer initial={website} businessId={businessId} lang={lang} readOnly privatePreview activePage={activePage} visualTemplate={visualTemplate} visualTemplateShowcase={visualTemplateShowcase} showAllTemplates={showAllTemplates} />;
}
