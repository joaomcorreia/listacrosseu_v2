import PopularCitiesManager from "@/components/PopularCitiesManager";

export default async function PopularCitiesPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <PopularCitiesManager lang={lang} />;
}
