import StaffMFAClient from '@/components/dashboard/StaffMFAClient';

export default async function StaffMFAPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <StaffMFAClient lang={lang} />;
}
