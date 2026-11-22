import OperationsAreaClient from "@/components/OperationsAreaClient";

export default async function CreatedBusinessesPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <OperationsAreaClient lang={lang} scope="created" title="User-created Businesses" description="Businesses classified through the authoritative owner-created source." />;
}
