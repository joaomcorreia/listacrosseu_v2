import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { localProofAllowed } from '@/components/generated-engine/local-access';
import LocalWebsiteClient from '@/components/generated-engine/LocalWebsiteClient';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Mesa & Mar · Local website proof', robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ view: string; page?: string[] }> }) {
  const { view, page } = await params;
  if (!localProofAllowed((await headers()).get('host')) || !['editor', 'preview'].includes(view)) notFound();
  if(page?.length && view!=='preview') notFound();
  return <LocalWebsiteClient initialPage={page?.join('/') || ''} mode={view === 'editor' ? 'editor' : 'preview'} />;
}
