import type { Metadata } from "next";
import Layout from "@/components/Layout";
import InnerPageHero from "@/components/InnerPageHero";
import { normalizeLang, SUPPORTED_LANGS } from "@/lib/lang";
import { generateSEO } from "@/lib/seo";
import { localizedDataSourcesPath, localizedPath } from "@/lib/localized-routes";

const copy = {
  en: { title: "Data sources", intro: "Information about the sources used by ListAcrossEU.", geography: "Geographic data", geographyBody: "Canonical country, city and settlement records are sourced from GeoNames data imported into the directory.", maps: "Map data", mapsBody: "Map presentation and attribution use OpenStreetMap contributors.", business: "Business data", businessBody: "Business records are persisted directory data; no external industry ranking is currently used.", home: "Home" },
  pt: { title: "Fontes de dados", intro: "Informação sobre as fontes usadas pelo ListAcrossEU.", geography: "Dados geográficos", geographyBody: "Os registos geográficos canónicos são baseados em dados GeoNames importados para o diretório.", maps: "Dados cartográficos", mapsBody: "A apresentação cartográfica e a atribuição usam contribuidores do OpenStreetMap.", business: "Dados de empresas", businessBody: "Os registos de empresas são dados persistidos do diretório; não é usado atualmente nenhum ranking externo de setores.", home: "Início" },
} as const;

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const lang = normalizeLang((await params).lang);
  const text = copy[lang as keyof typeof copy] || copy.en;
  return generateSEO({ title: text.title, description: text.intro, canonical: localizedDataSourcesPath(lang), hreflangPaths: Object.fromEntries(SUPPORTED_LANGS.map((code) => [code, localizedDataSourcesPath(code)])) }, lang);
}

export default async function DataSourcesPage({ params }: { params: Promise<{ lang: string }> }) {
  const lang = normalizeLang((await params).lang);
  const text = copy[lang as keyof typeof copy] || copy.en;
  return <Layout><InnerPageHero variant="tall" title={text.title} description={text.intro} breadcrumbs={[{ label: text.home, href: localizedPath(lang, "home") }, { label: text.title }]} /><main className="mx-auto w-full max-w-4xl px-4 py-14 sm:px-6"><div className="space-y-5">{[[text.geography, text.geographyBody], [text.maps, text.mapsBody], [text.business, text.businessBody]].map(([title, body]) => <section key={title} className="rounded-xl border border-slate-200 bg-white p-6"><h2 className="text-lg font-bold text-slate-950">{title}</h2><p className="mt-2 text-sm leading-6 text-slate-600">{body}</p></section>)}</div></main></Layout>;
}
