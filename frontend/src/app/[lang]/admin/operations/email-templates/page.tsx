import OperationsEmailTemplatesClient from '@/components/OperationsEmailTemplatesClient';

export default async function EmailTemplatesPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <OperationsEmailTemplatesClient lang={lang} />;
}
