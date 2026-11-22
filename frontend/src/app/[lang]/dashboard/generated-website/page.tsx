import { headers } from 'next/headers';
import { localProofAllowed } from '@/components/generated-engine/local-access';
import DashboardPageClient from '@/components/dashboard/DashboardPageClient';

export default async function GeneratedWebsiteDashboardPage({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{ business?: string }> }) {
  const { lang } = await params;
  const { business } = await searchParams;
  return <DashboardPageClient generatedEngineEnabled={localProofAllowed((await headers()).get('host'))} lang={lang} initialBusinessId={business ? Number(business) : undefined} initialPanel="generated-website" />;
}
