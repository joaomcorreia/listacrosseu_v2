'use client';

import Image from 'next/image';
import { useState } from 'react';
import { rankGeneratedWebsiteVisualTemplates } from './generated-website-visual-template-catalog';
import { listGeneratedWebsiteVisualTemplates, resolveGeneratedWebsiteVisualTemplate } from './generated-website-visual-template-registry';
import { inferGeneratedWebsiteTemplateContext } from './generated-website-template-recommendations';
import type { GeneratedWebsite } from './generated-page-schema';

type Props = {
  website: GeneratedWebsite;
  previewTemplateId?: string;
  showAllTemplates?: boolean;
  onPreviewTemplate?: (templateId: string) => void;
  onPreviewWebsite?: (templateId: string) => void;
  onPersistTemplate?: (templateId: string) => Promise<void>;
};

const REASON_COPY = {
  occupation: 'Best match for this business type',
  keyword: 'Matches this business context',
  category: 'Compatible with this category',
  generic: 'General-purpose fallback',
} as const;

type TemplateCardItem = {
  template: ReturnType<typeof listGeneratedWebsiteVisualTemplates>[number];
  reason?: keyof typeof REASON_COPY;
  badge?: string;
};

export default function GeneratedWebsiteVisualTemplateSelector({ website, previewTemplateId, showAllTemplates = false, onPreviewTemplate, onPreviewWebsite, onPersistTemplate }: Props) {
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const content = website.website.content;
  const context = inferGeneratedWebsiteTemplateContext({
    category: content?.category,
    categorySlug: content?.category_slug,
    businessName: website.business_name,
    businessType: content?.business_type,
    services: content?.services,
  });
  const recommendations = rankGeneratedWebsiteVisualTemplates(listGeneratedWebsiteVisualTemplates(), {
    occupations: context.occupationTags,
    keywords: context.keywordAliases,
    categories: context.categories,
  });
  const selectedId = resolveGeneratedWebsiteVisualTemplate(previewTemplateId || website.template_id).id;
  const persistedId = resolveGeneratedWebsiteVisualTemplate(website.template_id).id;
  const allTemplates = listGeneratedWebsiteVisualTemplates();
  const compatible = recommendations.filter(({ reason }) => reason !== 'generic');
  // The highest-scoring registry match is the recommendation. Other genuine
  // metadata matches remain available without exposing unrelated templates.
  const recommended = compatible.slice(0, 1);
  const otherCompatible = compatible.slice(1);
  const generic = recommendations.filter(({ reason }) => reason === 'generic');
  const restaurantContext = context.occupationTags.some((tag) => ['restaurant', 'cafe', 'bakery', 'pastry-shop'].includes(tag))
    || context.categories.some((category) => ['restaurant', 'cafe', 'bakery', 'pastry-shops', 'bars-pubs', 'catering-service'].includes(category));
  const visibleGeneric = restaurantContext ? [] : generic;
  const visibleIds = new Set([...recommended, ...otherCompatible, ...visibleGeneric].map(({ template }) => template.id));
  const developmentOnly = showAllTemplates
    ? allTemplates.filter((template) => !visibleIds.has(template.id)).map((template) => ({ template }))
    : [];

  const saveTemplate = async () => {
    if (!onPersistTemplate || selectedId === persistedId) return;
    setSaving(true);
    setSaveError('');
    try {
      await onPersistTemplate(selectedId);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Unable to save the selected template.');
    } finally {
      setSaving(false);
    }
  };

  const orderedCards: TemplateCardItem[] = [
    ...recommended.map(({ template, reason }) => ({ template, reason, badge: 'Recommended' })),
    ...otherCompatible.map(({ template, reason }) => ({ template, reason, badge: 'Compatible' })),
    ...visibleGeneric.map(({ template, reason }) => ({ template, reason, badge: 'General purpose' })),
    ...developmentOnly.map(({ template }) => ({ template, badge: 'Development' })),
  ];

  const cards = (items: TemplateCardItem[]) => <div className="template-picker-scroll mt-3 flex snap-x snap-mandatory gap-4 overflow-x-auto px-1 pb-3" role="list">
    {items.map(({ template, reason, badge }) => {
      const previewing = selectedId === template.id;
      const current = persistedId === template.id;
      return <div key={template.id} className="w-[min(22rem,86vw)] shrink-0 snap-start" role="listitem">
        <button
          type="button"
          onClick={() => onPreviewTemplate?.(template.id)}
          aria-pressed={previewing}
          aria-label={`${template.name}${previewing ? ', selected for preview' : ''}${current ? ', current saved template' : ''}`}
          className={`group flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-2xl border-2 bg-white text-left shadow-sm transition duration-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 ${previewing ? 'border-blue-700 bg-blue-50/60 shadow-md' : 'border-slate-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md'}`}
        >
          <div className="generated-template-preview-viewport relative aspect-[16/9] overflow-hidden border-b border-slate-200 bg-gradient-to-br from-slate-100 via-white to-slate-200">
            {template.previewImage ? <Image src={template.previewImage} alt={`${template.name} preview`} fill sizes="(max-width: 640px) 86vw, 352px" className="object-cover" /> : <div className="flex h-full items-center justify-center px-6 text-center text-xs font-bold uppercase tracking-[0.18em] text-slate-400" aria-label="Preview image not available">Template preview</div>}
            <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
              {badge && <span className="rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-700 shadow-sm">{badge}</span>}
              {previewing && <span className="rounded-full bg-blue-700 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white shadow-sm">Previewing</span>}
              {current && <span className="rounded-full bg-slate-900 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white shadow-sm">Current</span>}
            </div>
          </div>
          <div className="flex flex-1 flex-col p-4">
            <div className="flex items-start justify-between gap-3"><span className="text-base font-black text-slate-900">{template.name}</span><span aria-hidden="true" className="text-lg leading-none text-blue-700">{previewing ? '✓' : '→'}</span></div>
            <p className="mt-2 text-sm leading-5 text-slate-600">{template.description}</p>
            {reason && <p className="mt-3 text-xs font-bold text-blue-700">{REASON_COPY[reason]}</p>}
            <div className="mt-3 flex flex-wrap gap-1.5">{template.styleTags.slice(0, 3).map((tag) => <span key={tag} className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">{tag}</span>)}</div>
            <span className="mt-4 inline-flex items-center text-xs font-bold text-blue-700">{previewing ? 'Selected for preview' : 'Select template'}<span aria-hidden="true" className="ml-1">→</span></span>
          </div>
        </button>
      </div>;
    })}
  </div>;

  return <aside className="mx-auto mb-5 max-w-6xl rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Website templates">
    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Recommended for {context.displayLabel}</p>
    <section className="mt-3 rounded-xl border border-blue-200 bg-blue-50 p-3" aria-live="polite"><p className="text-sm font-semibold text-slate-900">{selectedId === persistedId ? `Current template: ${resolveGeneratedWebsiteVisualTemplate(selectedId).name}` : `Previewing ${resolveGeneratedWebsiteVisualTemplate(selectedId).name}`}</p><p className="mt-1 text-xs text-slate-700">{selectedId === persistedId ? 'This is the saved Website template.' : 'This preview has not changed your Website. Save this template when you are ready to choose it for your new Website.'}</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => onPreviewWebsite?.(selectedId)} disabled={!onPreviewWebsite} className="inline-flex rounded-lg border border-blue-700 bg-white px-3 py-2 text-xs font-bold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-60">Preview website</button><button type="button" onClick={() => void saveTemplate()} disabled={saving || !onPersistTemplate || selectedId === persistedId} className="inline-flex rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60">{saving ? 'Saving template…' : selectedId === persistedId ? 'Current template' : 'Save this template'}</button></div>{saveError && <p role="alert" className="mt-2 text-xs font-semibold text-red-700">{saveError}</p>}</section>
    {orderedCards.length ? cards(orderedCards) : <p className="mt-2 text-sm text-slate-600">Choose a registered visual template for this website.</p>}
    {developmentOnly.length > 0 && <p className="mt-1 text-xs text-slate-500">Development-only templates are marked in the selector and are not normal customer recommendations.</p>}
  </aside>;
}
