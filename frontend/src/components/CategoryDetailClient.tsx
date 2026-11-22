"use client";

import { useEffect, useState } from "react";
import Link from "@/components/NavigationLink";
import { translations, useTranslations } from "@/i18n/translations";
import { localizedPath } from "@/lib/localized-routes";
import {
  fetchCategories,
  fetchBusinesses,
  type Category,
  type BusinessSearchResult,
} from "@/lib/api/listings";
import InfoBoxes from "@/components/InfoBoxes";
import { getInfoBoxes } from "@/content/infoboxes";
import BlogPostsSlider from "@/components/blog/BlogPostsSlider";
import DirectoryViewToggle, { type DirectoryView } from "@/components/DirectoryViewToggle";
import DirectoryBusinessSections from "@/components/DirectoryBusinessSections";
import { useDirectoryPageEditor } from "@/components/DirectoryPageEditor";
import UserSuppliedLink from "@/components/UserSuppliedLink";
import BusinessCard from "@/components/BusinessCard";

interface CategoryDetailClientProps {
  categorySlug: string;
  lang: string;
  initialCategory?: Category;
  initialCategories?: Category[];
  initialHub?: CategoryHub;
}
export type CategoryHub = { content: { title: string; subtitle: string; intro: string; hero_image: string; cta_label?: string; cta_href?: string; seo_title?: string; meta_description?: string }; blocks: Array<{ type: string; title: string; url?: string; countries?: Array<{ name: string; count: number; url: string; claimed_count: number; generated_count: number; businesses?: BusinessSearchResult["results"] }>; match_count?: number }>; business_count: number; indexing_mode?: "auto" | "index" | "noindex" };

export default function CategoryDetailClient({ categorySlug, lang, initialCategory, initialCategories, initialHub }: CategoryDetailClientProps) {
  const t = useTranslations(lang);
  const directory = t.directory ?? translations.en.directory;
  const categoriesText = directory.categories ?? translations.en.directory.categories;
  const categoryLoadError = categoriesText.errorLoad;
  const [category, setCategory] = useState<Category | null>(initialCategory || null);
  const [businesses, setBusinesses] = useState<BusinessSearchResult | null>(null);
  const [allCategories, setAllCategories] = useState<Category[]>(initialCategories || []);
  const [loading, setLoading] = useState(!initialCategory || !initialHub);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [hub, setHub] = useState<CategoryHub | null>(initialHub || null);
  const [view, setView] = useState<DirectoryView>("grid");
  const directoryEditor = useDirectoryPageEditor({
    scope: "category",
    slug: categorySlug,
    defaults: {
      hero_image: "",
      title: categorySlug.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
      subtitle: "Explore businesses in this category across Europe.",
      intro: "",
      cta_label: "",
      cta_href: "",
    },
  });
  const { content, editable, editMode, toolbar } = directoryEditor;
  const pageContent = hub?.content || content;

  const limit = 24;
  const format = (template: string, values: Record<string, string | number>) =>
    Object.entries(values).reduce(
      (result, [key, value]) =>
        result.replace(new RegExp(`\\{${key}\\}`, "g"), String(value)),
      template,
    );

  useEffect(() => {
    let cancelled = false;

    if (page === 0 && initialCategory && initialCategories && initialHub) {
      setLoading(false);
      setHasMore(false);
      return () => { cancelled = true; };
    }

    async function loadData() {
      try {
        setLoading(true);
        setError(null);

        const [categoriesData, businessesData, hubResponse] = await Promise.all([
          initialCategories ? Promise.resolve(initialCategories) : fetchCategories(lang),
          fetchBusinesses({ 
            category: categorySlug, 
            include_children: true,
            limit: limit,
            offset: page * limit 
          }),
          initialHub ? Promise.resolve(null) : fetch(`/api/content/category-hub/${encodeURIComponent(categorySlug)}/?lang=${encodeURIComponent(lang)}`),
        ]);

        if (cancelled) return;

        // Find the current category
        const currentCategory = categoriesData.find(cat => cat.slug === categorySlug || cat.localized_slug === categorySlug);
        setCategory(currentCategory || null);
        setAllCategories(categoriesData);
        if (hubResponse?.ok) setHub(await hubResponse.json());
        
        if (page === 0) {
          setBusinesses(businessesData);
        } else {
          // Append for pagination
          setBusinesses(prev => prev ? {
            ...businessesData,
            results: [...prev.results, ...businessesData.results]
          } : businessesData);
        }

        setHasMore(businessesData.results.length === limit);
        
      } catch (err) {
        console.error(err);
        if (!cancelled) {
          setError(categoryLoadError);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadData();
    return () => {
      cancelled = true;
    };
  }, [categorySlug, page, lang, categoryLoadError, initialCategory, initialCategories, initialHub]);

  useEffect(() => {
    const saved = window.localStorage.getItem("listacrosseu-directory-view");
    if (saved === "grid" || saved === "list") setView(saved);
  }, []);

  const changeView = (nextView: DirectoryView) => {
    setView(nextView);
    window.localStorage.setItem("listacrosseu-directory-view", nextView);
  };

  const loadMore = () => {
    if (!loading && hasMore) {
      setPage(prev => prev + 1);
    }
  };

  const tierOrder: Record<string, number> = { premium: 0, claimed: 1, free: 2 };
  const sortedBusinesses = businesses
    ? [...businesses.results].sort(
        (a: any, b: any) =>
          (tierOrder[a.tier ?? "free"] ?? 2) - (tierOrder[b.tier ?? "free"] ?? 2)
      )
    : [];
  const infoBoxes = getInfoBoxes(lang, categorySlug);

  if (loading && page === 0) {
    return (
      <div>
        {/* Hero Section Skeleton */}
        <section className="relative isolate -mt-16 pt-16 bg-gradient-to-r from-purple-600 to-purple-700">
          <div className="mx-auto max-w-6xl px-4 py-20">
            <div className="text-center">
              <div className="animate-pulse">
                <div className="h-12 bg-purple-300 rounded w-64 mx-auto mb-6"></div>
                <div className="h-6 bg-purple-300 rounded w-96 mx-auto"></div>
              </div>
            </div>
          </div>
        </section>

        {/* Content Skeleton */}
        <section className="py-16">
          <div className="mx-auto max-w-6xl px-4">
            <div className="space-y-4">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="animate-pulse rounded-lg bg-white p-6 shadow-sm">
                  <div className="h-5 bg-slate-200 rounded w-48 mb-2"></div>
                  <div className="h-4 bg-slate-200 rounded w-64 mb-3"></div>
                  <div className="h-3 bg-slate-200 rounded w-full"></div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <section className="relative isolate -mt-16 pt-16 bg-gradient-to-r from-red-600 to-red-700">
          <div className="mx-auto max-w-6xl px-4 py-20">
            <div className="text-center text-white">
              <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
                {categoriesText.errorTitle}
              </h1>
              <p className="mt-6 text-xl leading-8 text-red-100">
                {error}
              </p>
            </div>
          </div>
        </section>
      </div>
    );
  }

  if (!category) {
    return (
      <div>
        <section className="relative isolate -mt-16 pt-16 bg-gradient-to-r from-slate-600 to-slate-700">
          <div className="mx-auto max-w-6xl px-4 py-20">
            <div className="text-center text-white">
              <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
                {categoriesText.notFoundTitle}
              </h1>
              <p className="mt-6 text-xl leading-8 text-slate-100">
                {format(categoriesText.notFoundBody, { category: categorySlug })}
              </p>
              <div className="mt-8">
                <Link
                  href={`/${lang}/categories`}
                  className="inline-flex items-center gap-2 rounded-md bg-white px-4 py-2 text-sm font-medium text-slate-900 hover:bg-slate-100 transition-colors"
                >
                  {categoriesText.backToCategories}
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div>
      {/* Hero Section */}
      <section className="relative isolate -mt-16 overflow-hidden bg-gradient-to-r from-purple-600 to-purple-700 bg-cover bg-center" style={pageContent.hero_image ? { backgroundImage: `linear-gradient(90deg, rgba(54, 20, 103, 0.88), rgba(126, 34, 206, 0.68)), url(${pageContent.hero_image})` } : undefined}>
        <div className="mx-auto max-w-6xl px-4 py-20">
          <div className="text-center">
            {editable("title", pageContent.title || category.name, "text-4xl font-bold tracking-tight text-white sm:text-5xl", "h1")}
            {editable("subtitle", pageContent.subtitle || (businesses?.total ? format(categoriesText.heroCount, { count: businesses.total.toLocaleString(), category: category.name }) : format(categoriesText.heroTitle, { category: category.name })), "mt-6 text-xl leading-8 text-purple-100", "p", true)}
            {pageContent.cta_label && (editMode ? <div className="mt-7 inline-flex rounded-md bg-white px-4 py-2 text-sm font-semibold text-purple-800">{editable("cta_label", pageContent.cta_label)}</div> : <UserSuppliedLink href={pageContent.cta_href || `/${lang}/list-your-business`} className="mt-7 inline-flex rounded-md bg-white px-4 py-2 text-sm font-semibold text-purple-800 shadow-sm hover:bg-purple-50">{pageContent.cta_label}</UserSuppliedLink>)}
            <div className="mt-8">
              <Link
                href={`/${lang}/categories`}
                className="inline-flex items-center gap-2 rounded-md bg-purple-500 px-4 py-2 text-sm font-medium text-white hover:bg-purple-400 transition-colors"
              >
                {categoriesText.allCategories}
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <section className="py-16">
        <div className="mx-auto max-w-6xl px-4">
          <div className="lg:grid lg:grid-cols-4 lg:gap-8">
            {/* Main content area */}
            <div className="lg:col-span-3">
              {pageContent.intro && <div className="mb-10 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">{editable("intro", pageContent.intro, "text-base leading-7 text-slate-700", "p", true)}</div>}
              {infoBoxes && (
                <div className="mb-10">
                  <InfoBoxes
                    title={`About ${category.name} in the EU`}
                    subtitle={infoBoxes.subtitle}
                    items={infoBoxes.items}
                  />
                </div>
              )}
              {hub?.blocks.find((block) => block.type === "countries_for_category")?.countries?.length ? (
                <div className="space-y-8">
                  {hub.blocks.filter((block) => block.type === "countries_for_category").map((block) => <section key={block.title} aria-labelledby="category-countries-heading"><div className="mb-5 flex items-end justify-between gap-3"><h2 id="category-countries-heading" className="text-2xl font-bold text-slate-900">{block.title}</h2><span className="text-sm text-slate-500">{block.match_count || 0} countries</span></div><div className="space-y-10">{block.countries?.map((country) => <section key={country.url} aria-labelledby={`category-country-${country.name.replace(/\s+/g, "-")}`}><div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h3 id={`category-country-${country.name.replace(/\s+/g, "-")}`} className="text-xl font-bold text-slate-900">{country.name}</h3><p className="text-sm text-slate-500">{country.count.toLocaleString()} matching businesses</p></div><Link href={country.url} className="text-sm font-semibold text-purple-700 hover:underline">View all in {country.name} →</Link></div>{country.businesses?.length ? <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">{country.businesses.map((business) => <BusinessCard key={business.id} business={business as any} lang={lang} />)}</div> : <Link href={country.url} className="text-sm font-semibold text-purple-700 hover:underline">View listings →</Link>}</section>)}</div></section>)}
                  {hub.blocks.filter((block) => block.type === "country_category").map((block) => <section key={`${block.title}-${block.url}`} className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="text-xl font-bold text-slate-900">{block.title}</h2><p className="mt-2 text-sm text-slate-600">{block.match_count || 0} matching businesses</p><Link href={block.url || "#"} className="mt-3 inline-block text-sm font-semibold text-purple-700">View listings →</Link></section>)}
                  {!hub.blocks.some((block) => block.type === "countries_for_category") && hub.blocks.some((block) => block.type === "europe_listings") && businesses && businesses.results.length > 0 && <DirectoryBusinessSections businesses={sortedBusinesses as any} view={view} lang={lang} />}
                </div>
              ) : businesses && businesses.results.length > 0 && (!hub || hub.blocks.some((block) => block.type === "europe_listings")) ? (
                <div>
                  <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <h2 className="text-2xl font-bold text-slate-900">
                      {format(categoriesText.resultsTitle, { category: category.name })}
                    </h2>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-sm text-slate-600">
                        {format(categoriesText.totalLabel, { count: businesses.total.toLocaleString() })}
                      </span>
                      <DirectoryViewToggle value={view} onChange={changeView} />
                    </div>
                  </div>

                  <DirectoryBusinessSections businesses={sortedBusinesses as any} view={view} lang={lang} />
                  
                  {/* Load More Button */}
                  {hasMore && (
                    <div className="mt-12 text-center">
                      <button
                        onClick={loadMore}
                        disabled={loading}
                        className="inline-flex items-center gap-2 rounded-md bg-purple-600 px-6 py-3 text-sm font-medium text-white hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                        {loading ? categoriesText.loading : categoriesText.loadMore}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-lg bg-white p-12 text-center shadow-sm">
                  <div className="text-slate-400">
                    <svg className="mx-auto h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                    </svg>
                  </div>
                  <h3 className="mt-4 text-lg font-medium text-slate-900">
                    {category ? `No businesses listed in ${category.name} yet.` : categoriesText.noBusinessesTitle}
                  </h3>
                  <p className="mt-2 text-slate-600">
                    {category ? "This public category is ready for new listings." : categoriesText.noBusinessesBody}
                  </p>
                </div>
              )}
            </div>

            {/* Sidebar */}
            <div className="lg:col-span-1 mt-12 lg:mt-0">
              <div className="sticky top-8 space-y-6">
                <div className="rounded-lg bg-white p-6 shadow-sm">
                  <h3 className="text-lg font-medium text-slate-900 mb-4">
                    {categoriesText.otherCategories}
                  </h3>
                  <div className="space-y-2">
                    {allCategories
                      .filter(cat => cat.slug !== categorySlug && cat.localized_slug !== categorySlug)
                      .slice(0, 6)
                      .map((cat) => (
                      <Link
                        key={cat.id}
                        href={localizedPath(lang, 'category', { categorySlug: cat.localized_slug || cat.slug })}
                        className="block text-sm text-purple-600 hover:text-purple-800 transition-colors"
                      >
                        {cat.localized_name || cat.name}
                        {cat.business_count && (
                          <span className="text-slate-500 ml-1">
                            ({cat.business_count})
                          </span>
                        )}
                      </Link>
                    ))}
                  </div>
                  {allCategories.length > 7 && (
                    <div className="mt-4 pt-4 border-t">
                      <Link
                        href={`/${lang}/categories`}
                        className="text-sm font-medium text-purple-600 hover:text-purple-800 transition-colors"
                      >
                        {categoriesText.viewAllCategories}
                      </Link>
                    </div>
                  )}
                </div>

                <div className="rounded-lg bg-white p-6 shadow-sm">
                  <h3 className="text-lg font-medium text-slate-900 mb-4">
                    {categoriesText.searchBusinessesTitle}
                  </h3>
                  <p className="text-sm text-slate-600 mb-4">
                    {categoriesText.searchBusinessesBody}
                  </p>
                  <Link
                    href={`/${lang}/search?category=${categorySlug}`}
                    className="inline-flex items-center gap-2 rounded-md bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-700 transition-colors w-full justify-center"
                  >
                    {categoriesText.advancedSearch}
                    <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/>
                    </svg>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <BlogPostsSlider lang={lang} mode="eu" />
      {toolbar}
    </div>
  );
}
