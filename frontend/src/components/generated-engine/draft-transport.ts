import { existingSuggestionProvider } from './suggestions';
import type { Language, TextTarget, Website } from './model';

export type Publication = {
  status: 'draft' | 'published' | 'unpublished'; slug: string; slug_editable: boolean;
  published_revision: number | null; published_at: string | null; unpublished_at: string | null;
  draft_modified_at: string | null; has_draft_changes: boolean; available: boolean;
  entitlement: { plan: string; state: string; max_languages: number; can_publish: boolean; can_serve: boolean };
};
export type DraftPayload = { document: Website; revision: string; saved: boolean; publication?: Publication | null };
export type DraftTransport = {
  previewUrl: string;
  translate?: (language: Language, revision: string) => Promise<DraftPayload & {remaining: number; translated: number}>;
  publication?: (action: 'publish' | 'unpublish', revision: string) => Promise<DraftPayload>;
  setSlug?: (slug: string) => Promise<DraftPayload>;
  suggest: (site: Website, language: Language, target: TextTarget, previousSuggestion?: string) => ReturnType<ReturnType<typeof existingSuggestionProvider>>;
  save: (site: Website, revision: string) => Promise<DraftPayload>;
  upload: (file: File, revision: string) => Promise<{ asset_id: string; asset: { src: string }; revision: string }>;
};
export function csrfToken() {
  return decodeURIComponent(document.cookie.split('; ').find((cookie) => cookie.startsWith('csrftoken='))?.slice(10) || '');
}
export async function draftRequest(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, credentials: 'same-origin', cache: 'no-store', headers: { 'X-CSRFToken': csrfToken(), ...init?.headers } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.detail || `Request failed (${response.status}). Sign in again if your session expired.`);
  return payload;
}
export function businessDraftTransport(id: number, previewUrl = `/local-generated-engine/businesses/${id}/preview`): DraftTransport {
  const endpoint = `/api/dashboard/businesses/${id}/website/draft-v2/`;
  return {
    suggest: existingSuggestionProvider(async (_field, _current, language, _direction, context) => {
      const payload = await draftRequest(`${endpoint}suggest/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ document: context?.document, target: context?.target, language, ...(context?.previous_suggestion ? { previous_suggestion: context.previous_suggestion } : {}) }) });
      if (payload.language !== language || typeof payload.suggestion !== 'string' || !payload.suggestion.trim()) throw new Error('Invalid suggestion response. Your edits are unchanged.');
      return payload.suggestion;
    }),
    previewUrl,
    translate: (language, revision) => draftRequest(`${endpoint}translate/`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'If-Match': revision }, body: JSON.stringify({language}) }),
    publication: (action, revision) => draftRequest(`${endpoint}publication/`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'If-Match': revision }, body: JSON.stringify({ action }) }),
    setSlug: (slug) => draftRequest(`${endpoint}publication/`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug }) }),
    save: (site, revision) => draftRequest(endpoint, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': revision }, body: JSON.stringify(site) }),
    upload: (file, revision) => { const body = new FormData(); body.append('image', file); return draftRequest(`${endpoint}media/`, { method: 'POST', headers: { 'If-Match': revision }, body }); },
  };
}
