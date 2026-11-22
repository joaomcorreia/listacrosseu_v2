import { headers } from 'next/headers';
import { localProofAllowed } from '@/components/generated-engine/local-access';
import DashboardPageClient from '@/components/dashboard/DashboardPageClient';

export default async function DashboardPage({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{ business?: string; section?: string; setup?: string }> }) {
  const { lang } = await params;
  const { business, section, setup } = await searchParams;
  const initialPanel = section === 'claimed-listing' ? 'claimed-listing' : section === 'list-business' ? 'list-business' : section === 'generated-website' ? 'generated-website' : section === 'settings' || section === 'password' ? 'settings' : 'overview';
  return <DashboardPageClient generatedEngineEnabled={localProofAllowed((await headers()).get('host'))} lang={lang} initialBusinessId={business ? Number(business) : undefined} initialPanel={setup === 'password' ? 'settings' : initialPanel} passwordSetupRequired={setup === 'password'} />;
}
