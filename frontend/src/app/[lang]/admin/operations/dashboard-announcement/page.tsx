import OperationsDashboardAnnouncementClient from '@/components/OperationsDashboardAnnouncementClient';

export default async function DashboardAnnouncementPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <OperationsDashboardAnnouncementClient lang={lang} />;
}
