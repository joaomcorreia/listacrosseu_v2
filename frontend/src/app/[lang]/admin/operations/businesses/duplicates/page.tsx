import OperationsAreaClient from "@/components/OperationsAreaClient";

export default async function DuplicateBusinessesPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <OperationsAreaClient lang={lang} scope="duplicates" title="Duplicates" description="Duplicate and possible-duplicate signals for staff review." />;
}
