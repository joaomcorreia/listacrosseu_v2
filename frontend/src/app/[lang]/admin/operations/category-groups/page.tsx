import CategoryGroupsManager from "@/components/CategoryGroupsManager";

export default async function OperationsCategoryGroupsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <CategoryGroupsManager lang={lang} />;
}
