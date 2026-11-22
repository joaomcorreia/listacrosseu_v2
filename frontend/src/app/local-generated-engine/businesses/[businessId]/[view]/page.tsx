import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { localProofAllowed } from '@/components/generated-engine/local-access';
import BusinessWebsiteClient from '@/components/generated-engine/BusinessWebsiteClient';
import CreateWebsiteClient from '@/components/generated-engine/CreateWebsiteClient';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Private website draft', robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ businessId: string; view: string; page?: string[] }> }) {
  const { businessId, view, page } = await params;
  if (!localProofAllowed((await headers()).get('host')) || !/^\d+$/.test(businessId) || !['editor', 'preview','create'].includes(view)) notFound();
  if(page?.length && view!=='preview') notFound();
  if(view==='create') return <CreateWebsiteClient businessId={Number(businessId)} />;
  if(page?.length && view!=='preview') notFound();
  return <BusinessWebsiteClient initialPage={page?.join('/') || ''} businessId={Number(businessId)} mode={view === 'editor' ? 'editor' : 'preview'} />;
}
