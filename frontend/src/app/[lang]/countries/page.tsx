import type { Metadata } from "next";
import Layout from "@/components/Layout";
import InnerPageHero from "@/components/InnerPageHero";
import GeographicIndexPage from "@/components/GeographicIndexPage";
import { fetchPublicCountries } from "@/lib/geographic-index";
import { getTranslations } from "@/i18n/translations";
import { normalizeLang, SUPPORTED_LANGS } from "@/lib/lang";
import { generateSEO } from "@/lib/seo";
import { localizedPath } from "@/lib/localized-routes";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const lang = normalizeLang((await params).lang);
  const t = getTranslations(lang);
  return generateSEO({ title: t.pages.countriesTitle, description: t.directory.countries.exploreSubtitle, canonical: localizedPath(lang, "countries"), hreflangPaths: Object.fromEntries(SUPPORTED_LANGS.map((code) => [code, localizedPath(code, "countries")])) }, lang);
}

export default async function CountriesPage({ params }: { params: Promise<{ lang: string }> }) {
  const lang = normalizeLang((await params).lang);
  const t = getTranslations(lang);
  const countries = await fetchPublicCountries(lang).catch(() => []);
  return <Layout><InnerPageHero variant="tall" title={t.pages.countriesTitle} description={t.directory.countries.exploreSubtitle} breadcrumbs={[{ label: t.breadcrumbs.home, href: localizedPath(lang, "home") }, { label: t.pages.countriesTitle }]} /><GeographicIndexPage lang={lang} kind="countries" countries={countries} /></Layout>;
}
