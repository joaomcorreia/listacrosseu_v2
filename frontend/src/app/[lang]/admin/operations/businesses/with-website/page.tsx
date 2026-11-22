import OperationsAreaClient from "@/components/OperationsAreaClient";

export default async function BusinessesWithWebsitePage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <OperationsAreaClient lang={lang} scope="with-website" title="Businesses With Website" description="Complete Business inventory records with a persisted website URL." />;
}
