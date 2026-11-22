import type { Metadata } from "next";
import Layout from "@/components/Layout";
import InnerPageHero from "@/components/InnerPageHero";
import GeographicIndexPage from "@/components/GeographicIndexPage";
import { fetchPublicCities } from "@/lib/geographic-index";
import { getTranslations } from "@/i18n/translations";
import { normalizeLang, SUPPORTED_LANGS } from "@/lib/lang";
import { generateSEO } from "@/lib/seo";
import { localizedPath } from "@/lib/localized-routes";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const lang = normalizeLang((await params).lang);
  const t = getTranslations(lang);
  return generateSEO({ title: t.pages.citiesTitle, description: t.directory.cities.citiesWithBusinesses, canonical: localizedPath(lang, "cities"), hreflangPaths: Object.fromEntries(SUPPORTED_LANGS.map((code) => [code, localizedPath(code, "cities")])) }, lang);
}

export default async function CitiesPage({ params }: { params: Promise<{ lang: string }> }) {
  const lang = normalizeLang((await params).lang);
  const t = getTranslations(lang);
  const cities = await fetchPublicCities(lang).catch(() => []);
  return <Layout><InnerPageHero variant="tall" title={t.pages.citiesTitle} description={t.directory.cities.citiesWithBusinesses} breadcrumbs={[{ label: t.breadcrumbs.home, href: localizedPath(lang, "home") }, { label: t.pages.citiesTitle }]} /><GeographicIndexPage lang={lang} kind="cities" cities={cities} /></Layout>;
}
