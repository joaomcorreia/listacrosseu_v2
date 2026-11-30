import { headers } from 'next/headers';
import { resolveOwnerMicroSiteSection } from '@/lib/owner-microsite-navigation';
import { localProofAllowed } from '@/components/generated-engine/local-access';
import DashboardPageClient from '@/components/dashboard/DashboardPageClient';
import CustomerDashboardAnnouncement from '@/components/dashboard/CustomerDashboardAnnouncement';

export default async function DashboardPage({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{ business?: string; section?: string; micrositeSection?: string; setup?: string }> }) {
  const { lang } = await params;
  const { business, section, micrositeSection, setup } = await searchParams;
  const initialPanel = section === 'languages' ? 'languages' : section === 'edit-microsite' ? 'edit-microsite' : section === 'claimed-listing' ? 'claimed-listing' : section === 'list-business' ? 'list-business' : section === 'generated-website' ? 'generated-website' : section === 'settings' || section === 'password' ? 'settings' : 'overview';
  return <><CustomerDashboardAnnouncement lang={lang} /><DashboardPageClient key={`${lang}:${business || ''}:${initialPanel}`} initialMicroSiteSection={resolveOwnerMicroSiteSection(micrositeSection)} generatedEngineEnabled={localProofAllowed((await headers()).get('host'))} lang={lang} initialBusinessId={business ? Number(business) : undefined} initialPanel={setup === 'password' ? 'settings' : initialPanel} passwordSetupRequired={setup === 'password'} /></>;
}
