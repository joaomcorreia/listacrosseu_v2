import type { Metadata } from 'next';
import { INTERNAL_BACKEND_URL } from '@/lib/env.server';
import { discardFetchResponseBody } from '@/lib/discard-fetch-response-body';

async function loadPublishedWebsite(slug: string) {
  const response = await fetch(`${INTERNAL_BACKEND_URL}/api/listings/generated-websites/${encodeURIComponent(slug)}/`, { cache: 'no-store' }).catch(() => null);
  if (!response?.ok) {
    if (response) await discardFetchResponseBody(response);
    return null;
  }
  return response.json().catch(() => null);
}

export async function generatedWebsiteMetadata(slug: string): Promise<Metadata> {
  const payload = await loadPublishedWebsite(slug);
  if (!payload?.website) {
    return { title: 'Generated Website unavailable | ListAcrossEU', robots: { index: false, follow: false } };
  }
  const website = payload.website;
  const title = website.page_title || payload.business_name || 'Generated Website';
  const description = website.sections?.about?.text || website.sections?.hero?.tagline || `Discover ${payload.business_name || 'this business'} on ListAcrossEU.`;
  return {
    title,
    description,
    alternates: { canonical: `/en/generated/${slug}` },
    robots: { index: true, follow: true },
  };
}
