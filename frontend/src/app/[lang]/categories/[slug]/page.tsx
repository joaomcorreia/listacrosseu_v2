import Layout from "@/components/Layout";
import Breadcrumbs from "@/components/Breadcrumbs";
import CategoryDetailClient from "@/components/CategoryDetailClient";
import { generateSEO } from "@/lib/seo";
import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import { discardFetchResponseBody } from "@/lib/discard-fetch-response-body";
import { localizedCategoryPath } from "@/lib/localized-routes";
import { type Category } from "@/lib/api/listings";
import { type CategoryHub } from "@/components/CategoryDetailClient";
import { notFound, permanentRedirect } from "next/navigation";

interface CategoryPageProps {
  params: Promise<{
    lang: string;
    slug: string;
  }>;
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { lang, slug } = await params;

  let initialCategories: Category[] | undefined;
  let initialCategory: Category | undefined;
  let initialHub: CategoryHub | undefined;
  try {
    const [categoriesResponse, hubResponse] = await Promise.all([
      fetch(`${INTERNAL_BACKEND_URL}/api/listings/categories/?lang=${encodeURIComponent(lang)}`, { cache: "no-store" }),
      fetch(`${INTERNAL_BACKEND_URL}/api/content/category-hub/${encodeURIComponent(slug)}/?lang=${encodeURIComponent(lang)}`, { cache: "no-store" }),
    ]);
      if (!categoriesResponse.ok) await discardFetchResponseBody(categoriesResponse);
      if (!hubResponse.ok) await discardFetchResponseBody(hubResponse);
    if (categoriesResponse.ok) {
      initialCategories = (await categoriesResponse.json()) as Category[];
      initialCategory = initialCategories.find((item) => item.slug === slug || item.localized_slug === slug);
      const aliasCategory = initialCategories.find((item) => item.aliases?.some((alias) => alias.toLowerCase() === slug.toLowerCase()));
      if (!initialCategory && aliasCategory) {
        permanentRedirect(localizedCategoryPath(lang, aliasCategory.localized_slug || aliasCategory.slug));
      }
    }
    if (hubResponse.ok) initialHub = (await hubResponse.json()) as CategoryHub;
  } catch (error) {
    // next/navigation redirects are implemented as control-flow errors and
    // must not be swallowed by the network fallback.
    if (error && typeof error === "object" && "digest" in error && String(error.digest).startsWith("NEXT_REDIRECT")) throw error;
    // The client component retains its existing fallback fetch behavior.
  }

  // A category must be present in the canonical category index.  The hub
  // endpoint may return an empty/diagnostic payload for unknown slugs; that
  // is still a genuine route miss, not a valid empty category.
  if (!initialCategory) notFound();

  return (
    <Layout headerExtra={<Breadcrumbs current="Categories" />}>
      <CategoryDetailClient
        categorySlug={slug}
        lang={lang}
        initialCategory={initialCategory}
        initialCategories={initialCategories}
        initialHub={initialHub}
      />
    </Layout>
  );
}

type CategoryMetadata = {
  id: number;
  name: string;
  localized_name?: string;
  slug: string;
  localized_slug?: string;
  business_count?: number;
};

export async function generateMetadata({
  params,
}: CategoryPageProps) {
  const { lang, slug } = await params;
  let category: CategoryMetadata | null = null;
  let hub: { business_count?: number; indexing_mode?: "auto" | "index" | "noindex" } | null = null;
  try {
    const [response, hubResponse] = await Promise.all([
      fetch(`${INTERNAL_BACKEND_URL}/api/listings/categories/?lang=${encodeURIComponent(lang)}`, { cache: "no-store" }),
      fetch(`${INTERNAL_BACKEND_URL}/api/content/category-hub/${encodeURIComponent(slug)}/?lang=${encodeURIComponent(lang)}`, { cache: "no-store" }),
    ]);
      if (!response.ok) await discardFetchResponseBody(response);
      if (!hubResponse.ok) await discardFetchResponseBody(hubResponse);
    if (response.ok) category = ((await response.json()) as CategoryMetadata[]).find((item) => item.slug === slug || item.localized_slug === slug) || null;
    if (hubResponse.ok) hub = await hubResponse.json();
  } catch {
    category = null;
  }
  if (!category) {
    return generateSEO(
      {
        title: "Category",
        description: "This category is not currently available in the public directory.",
        canonical: localizedCategoryPath(lang, slug),
        noindex: true,
      },
      lang,
    );
  }
  const languages = ["en", "pt", "nl", "fr", "de", "es"];
  const hreflangPaths: Record<string, string> = {};
  await Promise.all(languages.map(async (language) => {
    try {
      const response = await fetch(`${INTERNAL_BACKEND_URL}/api/listings/categories/?lang=${language}`, { cache: "no-store" });
      if (!response.ok) { await discardFetchResponseBody(response); return; }
      const match = (await response.json() as CategoryMetadata[]).find((item) => item.id === category?.id);
      if (match) hreflangPaths[language] = localizedCategoryPath(language, match.localized_slug || match.slug);
    } catch { /* a missing alternate is omitted */ }
  }));
  const localizedName = category.localized_name || category.name;
  const indexingMode = hub?.indexing_mode || "auto";
  const noindex = indexingMode === "noindex" || (indexingMode === "auto" && !(hub?.business_count ?? category.business_count));
  return generateSEO({
    title: localizedName,
    description: `${localizedName} businesses in the ListAcrossEU public directory.`,
    canonical: localizedCategoryPath(lang, category.localized_slug || category.slug),
    hreflangPaths,
    noindex,
  }, lang);
}
