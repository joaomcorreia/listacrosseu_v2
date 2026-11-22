'use client';

import { Component, useState, type ErrorInfo, type ReactNode } from 'react';
import GeneratedWebsitePageRenderer from './GeneratedWebsitePageRenderer';
import { normalizeGeneratedWebsite, type GeneratedWebsite, type GeneratedWebsitePage } from './generated-page-schema';
import { resolveGeneratedTemplateId, resolveGeneratedTemplateVariant } from './generated-page-registry';
import type { GeneratedWebsiteVisualTemplateShowcase } from './generatedWebsiteShowcase';
import { resolveGeneratedWebsiteVisualTemplateId } from './generated-website-template-routing';
import GeneratedWebsiteVisualTemplateSelector from './GeneratedWebsiteVisualTemplateSelector';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';
import { GeneratedWebsiteEditorProvider, useGeneratedWebsiteEditor } from './GeneratedWebsiteEditorController';

type ReturnedWebsiteDraft = GeneratedWebsite['website'] & { template_id?: string; template_variant?: string };

function websiteDraftFromTemplateSaveResponse(data: { website?: ReturnedWebsiteDraft & { website?: ReturnedWebsiteDraft } }) {
  const candidate = data.website;
  if (candidate?.template_id) return candidate;
  return candidate?.website;
}

class GeneratedWebsiteRenderBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Generated Website render failed', error, info);
  }

  render() {
    if (this.state.failed) {
      return <main className="mx-auto max-w-2xl px-5 py-20 text-center"><h1 className="text-2xl font-black text-slate-900">Generated Website unavailable</h1><p className="mt-3 text-slate-600">This website could not be displayed right now. Please try again later.</p></main>;
    }
    return this.props.children;
  }
}

function GeneratedWebsiteRendererContent(props: { initial: GeneratedWebsite; businessId: string; lang: string; readOnly?: boolean; privatePreview?: boolean; activePage?: GeneratedWebsitePage; visualTemplate?: string; visualTemplateShowcase?: GeneratedWebsiteVisualTemplateShowcase; showAllTemplates?: boolean }) {
  const editor = useGeneratedWebsiteEditor();
  const website = editor.draft;
  const [templateError, setTemplateError] = useState('');
  // This is deliberately separate from the persisted Website template. It lets
  // an owner compare presentations without changing their draft until they
  // explicitly choose to save one.
  const [previewTemplateId, setPreviewTemplateId] = useState<string | undefined>(props.visualTemplate);

  const templateId = resolveGeneratedTemplateId(website.template_id);
  // A persisted template controls public rendering. The private preview can
  // temporarily override it without mutating the draft.
  const visualTemplate = resolveGeneratedWebsiteVisualTemplateId(website.template_id, previewTemplateId);

  const persistTemplate = async (nextTemplateId: string) => {
    setTemplateError('');
    const csrfToken = typeof document === 'undefined' ? '' : document.cookie.split('; ').find((cookie) => cookie.startsWith('csrftoken='))?.split('=').slice(1).join('=') || '';
    let response: Response;
    let data: { detail?: string; business_slug?: string; business_name?: string; website?: ReturnedWebsiteDraft; [key: string]: unknown } = {};
    try {
      response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${encodeURIComponent(props.businessId)}/website/`, {
        method: 'PATCH', credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken },
        body: JSON.stringify({ template_id: nextTemplateId }),
      });
      data = await response.json().catch(() => ({}));
    } catch {
      const message = 'Network error while saving the selected template.';
      setTemplateError(message);
      throw new Error(message);
    }
    const returnedDraft = websiteDraftFromTemplateSaveResponse(data);
    const returnedTemplateId = returnedDraft?.template_id;
    let message = '';
    if (response.status === 401 || response.status === 403) message = 'Authorization failed while saving the selected template.';
    else if (response.status === 400) message = data.detail || 'The selected template ID was rejected.';
    else if (!response.ok) message = data.detail || `Template save request failed (${response.status}).`;
    else if (!returnedDraft) message = 'Unexpected API response: the Website draft was missing.';
    else if (returnedTemplateId !== nextTemplateId) message = 'Unexpected API response: the saved template ID did not match the requested template.';
    if (message) {
      if (process.env.NODE_ENV !== 'production') console.error('Generated Website template save failed', { status: response.status, responseKeys: Object.keys(data), returnedTemplateId, requestedTemplateId: nextTemplateId });
      setTemplateError(message);
      throw new Error(message);
    }
    const confirmedDraft = returnedDraft as ReturnedWebsiteDraft;
    editor.setDraft(normalizeGeneratedWebsite({
      ...website,
      business_slug: data.business_slug || website.business_slug,
      business_name: data.business_name || website.business_name,
      template_id: confirmedDraft.template_id,
      template_variant: confirmedDraft.template_variant,
      website: confirmedDraft,
    }));
    // Return to the canonical persisted choice after a successful explicit
    // save. A manually supplied query preview remains an initial local choice
    // only; it never changes the public Website on its own.
    setPreviewTemplateId(undefined);
  };

  const previewWebsite = (nextTemplateId: string) => {
    // Template-selector previews always open the complete homepage. Inner
    // pages remain available through their dedicated preview links.
    const page = 'home';
    const query = new URLSearchParams({ business: props.businessId, page, template: nextTemplateId });
    window.open(`/${encodeURIComponent(props.lang)}/premium-preview?${query.toString()}`, '_blank', 'noopener,noreferrer');
  };

  const normalized = { ...website, template_id: templateId, template_variant: resolveGeneratedTemplateVariant(website.template_variant) };
  return <GeneratedWebsiteRenderBoundary>
    {props.privatePreview && !props.readOnly && <>
      <GeneratedWebsiteVisualTemplateSelector
        website={normalized}
        previewTemplateId={previewTemplateId}
        showAllTemplates={props.showAllTemplates}
        onPreviewTemplate={setPreviewTemplateId}
        onPreviewWebsite={previewWebsite}
        onPersistTemplate={persistTemplate}
      />
      {templateError && <p role="alert" className="mx-auto mb-4 max-w-6xl rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{templateError}</p>}
    </>}
    <GeneratedWebsitePageRenderer {...props} visualTemplate={visualTemplate} initial={normalized} />
  </GeneratedWebsiteRenderBoundary>;
}

export default function GeneratedWebsiteRenderer(props: { initial: GeneratedWebsite; businessId: string; lang: string; readOnly?: boolean; privatePreview?: boolean; activePage?: GeneratedWebsitePage; visualTemplate?: string; visualTemplateShowcase?: GeneratedWebsiteVisualTemplateShowcase; showAllTemplates?: boolean }) {
  const normalized = normalizeGeneratedWebsite(props.initial);
  return <GeneratedWebsiteEditorProvider initial={normalized} lang={props.lang}><GeneratedWebsiteRendererContent {...props} initial={normalized} /></GeneratedWebsiteEditorProvider>;
}
