import OperationsDashboardClient from "@/components/OperationsDashboardClient";

export default async function OperationsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <OperationsDashboardClient lang={lang} />;
}
