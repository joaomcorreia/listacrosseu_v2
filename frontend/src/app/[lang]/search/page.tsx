import Layout from "@/components/Layout";
import SearchPageNoSSR from "@/components/SearchPageNoSSR";
import Breadcrumbs from "@/components/Breadcrumbs";
import { generateSEO } from "@/lib/seo";
import { normalizeLang } from "@/lib/lang";
import { localizedPath } from "@/lib/localized-routes";
import { getSearchSeoCopy } from "@/lib/search-seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const searchSeo = getSearchSeoCopy(lang);
  return generateSEO(
    {
      title: searchSeo.title,
      description: searchSeo.description,
      canonical: localizedPath(normalizeLang(lang), "search"),
      noindex: true,
    },
    lang,
  );
}

export default async function SearchLangPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const normalizedLang = normalizeLang(lang);

  return (
    <Layout headerExtra={<Breadcrumbs current="Directory" />}>
      <SearchPageNoSSR initialLang={normalizedLang} />
    </Layout>
  );
}
