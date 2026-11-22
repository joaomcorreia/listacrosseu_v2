import OperationsAreaClient from "@/components/OperationsAreaClient";

export default async function ClaimedBusinessesPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <OperationsAreaClient lang={lang} scope="claimed" title="Claimed Businesses" description="Businesses classified as claimed existing listings." />;
}
