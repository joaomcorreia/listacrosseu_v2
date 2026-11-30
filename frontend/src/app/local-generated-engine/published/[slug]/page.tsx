import { cache } from 'react';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { localProofAllowed } from '@/components/generated-engine/local-access';
import { resolvePage } from '@/components/generated-engine/pages';
import { selectLanguage } from '@/components/generated-engine/model';
import { publishedMetadata } from '@/components/generated-engine/published-metadata';
import PublishedWebsiteClient from '@/components/generated-engine/PublishedWebsiteClient';
import type { Language, Website } from '@/components/generated-engine/model';
import { discardFetchResponseBody } from '@/lib/discard-fetch-response-body';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ slug: string; page?: string[] }>; searchParams: Promise<{ lang?: string }> };
const load = cache(async (slug: string) => {
  const host = (await headers()).get('host');
  if (!localProofAllowed(host) || !/^[a-z0-9-]{1,63}$/.test(slug)) notFound();
  const backend = new URL(process.env.BACKEND_URL || 'http://127.0.0.1:8041');
  if (!['127.0.0.1', 'localhost'].includes(backend.hostname) || backend.protocol !== 'http:') notFound();
  const response = await fetch(new URL(`/api/local-generated-engine/published/${slug}/`, backend), { cache: 'no-store' });
  if (!response.ok) {
    await discardFetchResponseBody(response);
    notFound();
  }
  const payload = await response.json();
  return { site: payload.document as Website, url: `http://${host}/local-generated-engine/published/${slug}` };
});

export async function generateMetadata({ params, searchParams }: Props) {
  const { site, url } = await load((await params).slug);
  const language=selectLanguage(site,(await searchParams).lang as Language);
  const pagePath=(await params).page?.join('/') || '';
  if(!resolvePage(site,language,pagePath)) notFound();
  return publishedMetadata(site, language, url, false, pagePath);
}

export default async function Page({ params, searchParams }: Props) {
  const { site, url } = await load((await params).slug);
  const language=selectLanguage(site,(await searchParams).lang as Language);
  const pagePath=(await params).page?.join('/') || '';
  if(!resolvePage(site,language,pagePath)) notFound();
  return <PublishedWebsiteClient site={site} initialLanguage={language} basePath={new URL(url).pathname} pagePath={pagePath} />;
}
