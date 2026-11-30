import { notFound, permanentRedirect } from "next/navigation";
import Layout from "@/components/Layout";
import CountryCategoryPageClient from "@/components/CountryCategoryPageClient";
import { generateSEO } from "@/lib/seo";
import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import { discardFetchResponseBody } from "@/lib/discard-fetch-response-body";
import { isSupportedLanguage } from "@/lib/lang";
import { countryCategoryCopy } from "@/lib/country-category-copy";
import { localizedLocationAlternates, localizedResolvedCategoryPath, matchesCategoryValue, matchesLocalizedValue } from "@/lib/location-pages";

type Country = { id: number; name: string; slug: string; code?: string; localized_name?: string; localized_slug?: string };
type Category = { id: number; name: string; slug: string; business_count?: number; localized_name?: string; localized_slug?: string; parent_id?: number | null; parent_slug?: string | null; parent_localized_slug?: string | null };

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(`${INTERNAL_BACKEND_URL}${path}`, { cache: "no-store" });
  if (!response.ok) { await discardFetchResponseBody(response); throw new Error(`Directory request failed: ${response.status}`); }
  return response.json() as Promise<T>;
}

async function resolvePageData(countrySlug: string, categorySlug: string, lang: string) {
  const [countries, categories] = await Promise.all([
    fetchJson<Country[]>(`/api/listings/countries/?lang=${encodeURIComponent(lang)}`),
    fetchJson<Category[]>(`/api/listings/categories/?lang=${encodeURIComponent(lang)}`),
  ]);
  const country = countries.find((item) => matchesLocalizedValue(countrySlug, [item.slug, item.localized_slug, item.name, item.localized_name, item.code]));
  const category = categories.find((item) => matchesCategoryValue(categorySlug, [item.slug, item.localized_slug, item.name, item.localized_name]));
  if (!country || !category) return null;

  const result = await fetchJson<{ total?: number; country_category_indexable?: boolean }>(
    `/api/listings/businesses/search/?country=${encodeURIComponent(country.slug)}&category=${encodeURIComponent(category.slug)}${category.parent_id ? "" : "&include_children=1"}&limit=1`,
  );

  let indexingMode: "auto" | "index" | "noindex" = "auto";
  try {
    const content = await fetchJson<{ indexing_mode?: "auto" | "index" | "noindex" }>(`/api/content/country-category/${encodeURIComponent(country.slug)}/${encodeURIComponent(category.slug)}/?lang=${encodeURIComponent(lang)}`);
    indexingMode = content.indexing_mode || "auto";
  } catch { /* an uncustomized page uses automatic indexability */ }
  return {
    country,
    category,
    listingCount: Number(result.total || 0),
    indexable: result.country_category_indexable === true,
    indexingMode,
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string; countrySlug: string; categorySlug: string }>;
}) {
  const { lang, countrySlug, categorySlug } = await params;
  if (!isSupportedLanguage(lang)) notFound();
  const data = await resolvePageData(countrySlug, categorySlug, lang);
  if (!data) notFound();
  const resolvedData = data;

  const path = localizedResolvedCategoryPath(
    lang,
    resolvedData.country.localized_slug || resolvedData.country.slug,
    resolvedData.category,
  );
  const hreflangPaths = await localizedLocationAlternates({ kind: "country-category", country: resolvedData.country, category: resolvedData.category, hierarchical: false, legacy: false });
  const copy = countryCategoryCopy(resolvedData.category, resolvedData.country, lang);
  return generateSEO(
    {
      title: copy.title,
      description: copy.description,
      canonical: path,
      hreflangPath: path,
      hreflangPaths,
      noindex: resolvedData.indexingMode === "noindex" || (resolvedData.indexingMode === "auto" && !resolvedData.indexable),
    },
    lang,
  );
}

export default async function CountryCategoryPage({
  params,
}: {
  params: Promise<{ lang: string; countrySlug: string; categorySlug: string }>;
}) {
  const { lang, countrySlug, categorySlug } = await params;
  if (!isSupportedLanguage(lang)) notFound();
  const data = await resolvePageData(countrySlug, categorySlug, lang);
  if (!data) notFound();
  const resolvedData = data;

  permanentRedirect(localizedResolvedCategoryPath(
    lang,
    resolvedData.country.localized_slug || resolvedData.country.slug,
    resolvedData.category,
  ));

  return (
    <Layout>
      <CountryCategoryPageClient
        lang={lang}
        country={resolvedData.country}
        category={resolvedData.category}
        listingCount={resolvedData.listingCount}
      />
    </Layout>
  );
}
