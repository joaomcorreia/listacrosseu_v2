import OperationsUncategorizedClient from "@/components/OperationsUncategorizedClient";
export default async function UncategorizedPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <OperationsUncategorizedClient lang={lang} />;
}
