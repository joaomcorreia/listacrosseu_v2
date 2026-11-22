import OperationsAreaClient from "@/components/OperationsAreaClient";

export default async function OperationsCountriesPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <OperationsAreaClient lang={lang} title="Countries" description="Country discovery media used by public CountryCards." media />;
}
