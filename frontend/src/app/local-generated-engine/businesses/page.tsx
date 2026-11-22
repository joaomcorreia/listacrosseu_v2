import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { localProofAllowed } from '@/components/generated-engine/local-access';
import BusinessDraftList from '@/components/generated-engine/BusinessDraftList';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Private website drafts', robots: { index: false, follow: false } };
export default async function Page() {
  if (!localProofAllowed((await headers()).get('host'))) notFound();
  return <BusinessDraftList />;
}
