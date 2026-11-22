'use client';
import { useEffect, useState } from 'react';
import type { DraftTransport, Publication } from './draft-transport';

export default function PublicationControls({ publication, transport, revision, dirty, saving, languageCount, onChange, customer = false }: {
  publication: Publication; transport: DraftTransport; revision: string; dirty: boolean; saving: boolean;
  customer?: boolean; languageCount: number; onChange: (value: Publication) => void;
}) {
  const [slug, setSlug] = useState(publication.slug);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  useEffect(() => setSlug(publication.slug), [publication.slug]);
  const entitlement = publication.entitlement;
  const exceeds = languageCount > entitlement.max_languages;
  const changed = dirty || publication.has_draft_changes;
  const run = async (action: 'publish' | 'unpublish' | 'slug') => {
    setBusy(action); setError('');
    try {
      const result = action === 'slug' ? await transport.setSlug?.(slug) : await transport.publication?.(action, revision);
      if (result?.publication) onChange(result.publication);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Publication failed. Your draft is retained.'); }
    finally { setBusy(''); }
  };
  return <section className="ge-editor-block" aria-label="Website publication">
    <h2>{publication.status === 'published' ? publication.available ? changed ? 'Published · draft changes' : 'Published' : 'Publication suspended' : publication.status === 'unpublished' ? 'Unpublished' : 'Not published'}</h2>
    <p className="ge-editor-hint">{entitlement.plan === 'generated_single' ? 'Single language' : entitlement.plan === 'generated_multilingual' ? 'Multilingual' : 'No website plan'} · {entitlement.state}. {entitlement.max_languages > 0 && `Publish up to ${entitlement.max_languages} language(s).`}</p>
    {!entitlement.can_publish ? <p>An active website entitlement is required to publish. Your draft stays available.</p> : exceeds && <p role="alert">Your plan allows {entitlement.max_languages} language(s). Reduce enabled languages before publishing.</p>}
    {publication.slug_editable ? <><label>Site address<input aria-label="Site address" value={slug} maxLength={63} onChange={(event) => setSlug(event.target.value)} /></label><button disabled={!!busy || saving || slug === publication.slug} onClick={() => void run('slug')}>Save site address</button></> : <small>Site address: {publication.slug}</small>}
    <div className="ge-editor-actions">
      <button disabled={!!busy || saving || dirty || !entitlement.can_publish || exceeds || (publication.status === 'published' && !changed)} onClick={() => void run('publish')}>{busy === 'publish' ? 'Publishing…' : publication.status === 'published' ? 'Publish Changes' : 'Publish'}</button>
      {publication.status === 'published' && <button disabled={!!busy || saving} onClick={() => void run('unpublish')}>{busy === 'unpublish' ? 'Unpublishing…' : 'Unpublish'}</button>}
      {publication.available && <a href={`/local-generated-engine/published/${publication.slug}`} target="_blank" rel="noreferrer">View Published Site ↗</a>}
    </div>
    {dirty && <p className="ge-editor-hint">Save your draft before publishing.</p>}
    <p className="ge-editor-hint">{customer ? 'Page content, business details and images stay unchanged until you publish changes. Payments are not yet active.' : 'Local publication only. Page content, business details and images stay frozen until you publish changes.'}</p>
    {error && <p role="alert">{error}</p>}
  </section>;
}
