import Layout from "@/components/Layout";
import InnerPageHero from "@/components/InnerPageHero";
import CategoriesPageClient from "@/components/CategoriesPageClient";
import { generateSEO } from "@/lib/seo";
import { getTranslations } from "@/i18n/translations";
import { normalizeLang } from "@/lib/lang";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const t = getTranslations(normalizeLang(lang));
  return generateSEO(
    {
      title: t.pages.categoriesTitle,
      description: t.directory.categories.searchBusinessesBody,
      canonical: `/${lang}/categories`,
    },
    lang,
  );
}

export default async function CategoriesPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const t = getTranslations(normalizeLang(lang));
  return (
    <Layout>
      <InnerPageHero variant="tall" title={t.pages.categoriesTitle} description={t.directory.categories.searchBusinessesBody} breadcrumbs={[{ label: t.breadcrumbs.home, href: `/${lang}` }, { label: t.pages.categoriesTitle }]} />
      <section className="py-16"><div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8"><CategoriesPageClient /></div></section>
    </Layout>
  );
}
