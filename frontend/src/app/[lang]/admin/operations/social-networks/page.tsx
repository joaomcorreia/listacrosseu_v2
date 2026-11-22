import OperationsSocialNetworksClient from "@/components/OperationsSocialNetworksClient";

export default async function OperationsSocialNetworksPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <OperationsSocialNetworksClient lang={lang} />;
}
