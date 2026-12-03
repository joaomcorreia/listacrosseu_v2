import Layout from "@/components/Layout";
import SearchPageNoSSR from "@/components/SearchPageNoSSR";
import Breadcrumbs from "@/components/Breadcrumbs";
import { generateSEO } from "@/lib/seo";
import { normalizeLang } from "@/lib/lang";
import { SUPPORTED_LANGS } from "@/lib/lang";
import { hasSearchQueryParams } from "@/lib/search-seo";

export async function generateMetadata({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { lang } = await params;
  const query = await searchParams;
  const normalized = normalizeLang(lang);
  const titles: Record<string, string> = {
    en: "Search for Your Business", pt: "Procure a sua empresa", nl: "Zoek uw bedrijf",
    fr: "Recherchez votre entreprise", de: "Finden Sie Ihr Unternehmen", es: "Busca tu negocio",
  };
  const descriptions: Record<string, string> = {
    en: "Find your existing listing and request ownership, or create a free listing if it is missing.",
    pt: "Encontre a sua ficha e solicite a propriedade, ou crie uma ficha gratuita se não existir.",
    nl: "Vind uw bestaande vermelding en vraag het eigendom aan, of maak gratis een vermelding aan als deze ontbreekt.",
    fr: "Trouvez votre fiche et demandez-en la propriété, ou créez une fiche gratuite si elle n’existe pas.",
    de: "Finden Sie Ihren bestehenden Eintrag und beantragen Sie die Inhaberschaft oder erstellen Sie kostenlos einen neuen Eintrag.",
    es: "Encuentra tu ficha y solicita la propiedad, o crea una ficha gratis si todavía no existe.",
  };
  return generateSEO({
    title: titles[normalized] || titles.en,
    description: descriptions[normalized] || descriptions.en,
    canonical: `/${normalized}/search-for-your-business`,
    hreflangPaths: Object.fromEntries(SUPPORTED_LANGS.map((language) => [language, `/${language}/search-for-your-business`])),
    noindex: hasSearchQueryParams(query),
  }, normalized);
}

export default async function SearchForBusinessPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  const normalized = normalizeLang(lang);
  const titles: Record<string, string> = {
    en: "Search for Your Business", pt: "Procure a sua empresa", nl: "Zoek uw bedrijf",
    fr: "Recherchez votre entreprise", de: "Finden Sie Ihr Unternehmen", es: "Busca tu negocio",
  };
  return <Layout headerExtra={<Breadcrumbs current={titles[normalized] || titles.en} />}><SearchPageNoSSR initialLang={normalized} claimableOnly /></Layout>;
}
