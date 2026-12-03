import PopularCategoriesManager from "@/components/PopularCategoriesManager";

export default async function OperationsPopularCategoriesPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <PopularCategoriesManager lang={lang} />;
}
