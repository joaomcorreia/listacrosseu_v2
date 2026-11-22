import OperationsAreaClient from "@/components/OperationsAreaClient";

export default async function BusinessesWithoutWebsitePage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <OperationsAreaClient lang={lang} scope="without-website" title="Businesses Without Website" description="Complete Business inventory records without a persisted website URL." />;
}
