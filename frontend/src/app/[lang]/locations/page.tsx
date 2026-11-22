import type { Metadata } from "next";
import Layout from "@/components/Layout";
import InnerPageHero from "@/components/InnerPageHero";
import GeographicIndexPage from "@/components/GeographicIndexPage";
import { fetchPublicTowns } from "@/lib/geographic-index";
import { getTranslations } from "@/i18n/translations";
import { normalizeLang, SUPPORTED_LANGS } from "@/lib/lang";
import { generateSEO } from "@/lib/seo";
import { localizedPath } from "@/lib/localized-routes";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const lang = normalizeLang((await params).lang);
  const t = getTranslations(lang);
  return generateSEO({ title: t.directory.locations.townsTitle, description: t.directory.locations.selectCountrySubtitle, canonical: localizedPath(lang, "locations"), hreflangPaths: Object.fromEntries(SUPPORTED_LANGS.map((code) => [code, localizedPath(code, "locations")])) }, lang);
}

export default async function LocationsPage({ params }: { params: Promise<{ lang: string }> }) {
  const lang = normalizeLang((await params).lang);
  const t = getTranslations(lang);
  const towns = await fetchPublicTowns(lang).catch(() => []);
  return <Layout><InnerPageHero variant="tall" title={t.directory.locations.townsTitle} description={t.directory.locations.selectCountrySubtitle} breadcrumbs={[{ label: t.breadcrumbs.home, href: localizedPath(lang, "home") }, { label: t.directory.locations.townsTitle }]} /><GeographicIndexPage lang={lang} kind="locations" towns={towns} /></Layout>;
}
