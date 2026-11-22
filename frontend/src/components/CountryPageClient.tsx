"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { normalizeLang } from "@/lib/lang";
import { getCountryLandingUiCopy, useTranslations } from "@/i18n/translations";
import {
  fetchBusinessesByLocation,
  fetchCountries,
  type Country,
  type BusinessSearchResult,
} from "@/lib/api/listings";
import DirectoryBusinessSections from "@/components/DirectoryBusinessSections";
import Breadcrumbs from "@/components/Breadcrumbs";
import AdPlaceholder from "@/components/ads/AdPlaceholder";
import BlogPostsSlider from "@/components/blog/BlogPostsSlider";
import DirectorySidebarLayout from "@/components/DirectorySidebarLayout";
import { useDirectoryPageEditor } from "@/components/DirectoryPageEditor";
import Link from "@/components/NavigationLink";
import { localizedCountryCategoryPath, localizedPath } from "@/lib/localized-routes";
import { CountryCityDiscoverySection, ScopedPopularCategoriesSection } from "@/components/ScopedDiscoverySections";
import UserSuppliedLink from "@/components/UserSuppliedLink";

interface CountryPageClientProps {
  countrySlug: string;
}

export default function CountryPageClient({ countrySlug }: CountryPageClientProps) {
  const params = useParams();
  const lang = normalizeLang(String(params?.lang || "en"));
  const t = useTranslations(lang);
  const landingCopy = getCountryLandingUiCopy(lang);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  
  const [country, setCountry] = useState<Country | null>(null);
  const [businesses, setBusinesses] = useState<BusinessSearchResult | null>(null);
  const [verifiedBusinesses, setVerifiedBusinesses] = useState<BusinessSearchResult['results']>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState<string>("");
  const [showAllTypes, setShowAllTypes] = useState(false);
  const listingsRef = useRef<HTMLDivElement | null>(null);
  const directoryEditor = useDirectoryPageEditor({
    scope: "country",
    slug: countrySlug,
    defaults: {
      hero_image: "",
      title: countrySlug.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
      subtitle: "Explore local businesses and services across Europe.",
      intro: "",
      cta_label: "",
      cta_href: "",
    },
  });
  const { content, editable, editMode, toolbar } = directoryEditor;
  
  const limit = 20;
  const errorMessage = t.directory.country.errorLoad;

  const format = (template: string, values: Record<string, string | number>) =>
    Object.entries(values).reduce(
      (result, [key, value]) =>
        result.replace(new RegExp(`\\{${key}\\}`, "g"), String(value)),
      template,
    );

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      try {
        setLoading(true);
        setError(null);

        // First load countries to find the current one
        const [countriesData, businessesData] = await Promise.all([
          fetchCountries(lang),
          fetchBusinessesByLocation(countrySlug, undefined, { limit: 50, offset: currentPage * limit, claimed_newest: true }),
        ]);

        if (cancelled) return;

        // Find the current country
        const currentCountry = countriesData.find(c => c.slug === countrySlug || c.localized_slug === countrySlug);
        if (!currentCountry) {
          throw new Error(`Country "${countrySlug}" not found`);
        }

        setCountry(currentCountry);
        setBusinesses(businessesData);
        setVerifiedBusinesses(
          businessesData.results
            .filter((business) => business.claimed_listing_published === true)
            .sort((a, b) => String(b.claimed_published_at || '').localeCompare(String(a.claimed_published_at || ''))),
        );
      } catch (err) {
        console.error(err);
        if (!cancelled) {
          setError(errorMessage);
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
  }, [countrySlug, currentPage, errorMessage]);

  useEffect(() => {
    const param = searchParams.get("cat") || "";
    setSelectedCategory((prev) => (prev !== param ? param : prev));
  }, [searchParams]);

  const handlePrevPage = () => {
    if (currentPage > 0) {
      setCurrentPage(currentPage - 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleNextPage = () => {
    if (businesses && (currentPage + 1) * limit < businesses.total) {
      setCurrentPage(currentPage + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const tierOrder: Record<string, number> = { premium: 0, claimed: 1, free: 2 };
  const sortedBusinesses = businesses
    ? [...businesses.results].sort(
        (a: any, b: any) =>
          (tierOrder[a.tier ?? "free"] ?? 2) - (tierOrder[b.tier ?? "free"] ?? 2)
      )
    : [];

  const categoryCounts = useMemo(() => {
    const results = businesses?.results || [];
    const map = new Map<
      string,
      { key: string; label: string; count: number }
    >();

    results.forEach((business: any) => {
      const categories = [business.category, ...(business.additional_categories || [])].filter(Boolean);
      (categories.length ? categories : [{ name: business.business_type || business.type || "Uncategorized", slug: "uncategorized" }]).forEach((category: any) => {
        const label = category.localized_name || category.name;
        const key = (category.localized_slug || category.slug || label).toString().trim();
        const normalizedKey = key.toLowerCase();
        const existing = map.get(normalizedKey);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(normalizedKey, { key, label, count: 1 });
        }
      });
    });

    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [businesses, verifiedBusinesses]);

  const filteredBusinesses = useMemo(() => {
    if (!selectedCategory) {
      return sortedBusinesses.filter((business: any) => business.claimed_listing_published !== true);
    }
    const normalized = selectedCategory.toLowerCase();
    return sortedBusinesses.filter((business: any) => business.claimed_listing_published !== true && (() => {
      const label =
        business.category?.name ||
        business.category_name ||
        business.business_type ||
        business.type ||
        "Uncategorized";
      const key = (business.category?.slug || label || "Uncategorized")
        .toString()
        .trim()
        .toLowerCase();
      const additionalMatches = (business.additional_categories || []).some(
        (additionalCategory: any) =>
          additionalCategory.slug?.toLowerCase() === normalized ||
          additionalCategory.name?.toLowerCase() === normalized,
      );
      return key === normalized || label.toLowerCase() === normalized || additionalMatches;
    })());
  }, [selectedCategory, sortedBusinesses]);

  const filteredClaimedBusinesses = useMemo(() => {
    if (!selectedCategory) return verifiedBusinesses;
    const normalized = selectedCategory.toLowerCase();
    return verifiedBusinesses.filter((business: any) => {
      const label = business.category?.name || business.category_name || business.business_type || business.type || "Uncategorized";
      const key = (business.category?.slug || label || "Uncategorized").toString().trim().toLowerCase();
      const additionalMatches = (business.additional_categories || []).some(
        (additionalCategory: any) =>
          additionalCategory.slug?.toLowerCase() === normalized ||
          additionalCategory.name?.toLowerCase() === normalized,
      );
      return key === normalized || label.toLowerCase() === normalized || additionalMatches;
    });
  }, [selectedCategory, verifiedBusinesses]);

  const spotlightBusinesses = filteredClaimedBusinesses.slice(0, 12);
  const spotlightIds = spotlightBusinesses.map((business) => business.id);
  const directoryBusinesses = [
    ...filteredClaimedBusinesses.filter((business) => !spotlightIds.includes(business.id)),
    ...filteredBusinesses,
  ];

  const categoryGroups = useMemo(() => {
    const groups = new Map<string, { category: any; businesses: BusinessSearchResult['results'] }>();
    (businesses?.results || []).filter((business) => !spotlightIds.includes(business.id)).forEach((business) => {
      const categories = [business.category, ...(business.additional_categories || [])].filter(Boolean);
      categories.forEach((category) => {
        const current = groups.get(category!.slug) || { category, businesses: [] };
        if (!current.businesses.some((item) => item.id === business.id)) current.businesses.push(business);
        groups.set(category!.slug, current);
      });
    });
    return Array.from(groups.entries()).sort((a, b) => b[1].businesses.length - a[1].businesses.length);
  }, [businesses, spotlightIds]);

  const paidWebsites = useMemo(() => (businesses?.results || []).filter((business) => {
    const website = (business as any).premium_sidebar?._website;
    return Boolean(business.tier === 'claimed' && website?.published === true && website?.published_snapshot?.website_slug);
  }), [businesses]);

  const countryPath = country ? (country.localized_slug || country.slug) : countrySlug;

  const updateCategoryParam = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value) {
      params.set("cat", value);
    } else {
      params.delete("cat");
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const handleCategorySelect = (value: string) => {
    setSelectedCategory(value);
    updateCategoryParam(value);
    listingsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleClearCategory = () => {
    setSelectedCategory("");
    updateCategoryParam("");
    listingsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (loading) {
    return (
      <div>
        {/* Hero Section Skeleton */}
        <section className="relative isolate -mt-16 pt-16 bg-gradient-to-r from-blue-600 to-blue-700">
          <div className="mx-auto max-w-7xl px-4 py-20">
            <div className="text-center">
              <div className="animate-pulse">
                <div className="h-12 bg-blue-400 rounded w-64 mx-auto mb-6"></div>
                <div className="h-6 bg-blue-300 rounded w-96 mx-auto"></div>
              </div>
            </div>
          </div>
        </section>

        {/* Breadcrumbs Skeleton */}
        <div className="bg-slate-50 border-b border-slate-200 py-3">
          <div className="mx-auto max-w-7xl px-4">
            <div className="animate-pulse">
              <div className="h-4 bg-slate-200 rounded w-48"></div>
            </div>
          </div>
        </div>

        {/* Content Skeleton */}
        <section className="py-16">
          <div className="mx-auto max-w-7xl px-4">
            <div className="lg:grid lg:grid-cols-4 lg:gap-8">
              <div className="lg:col-span-3">
                <div className="space-y-4">
                  {[...Array(3)].map((_, i) => (
                    <div
                      key={i}
                      className="animate-pulse rounded-lg bg-white p-6 shadow-sm"
                    >
                      <div className="h-5 bg-slate-200 rounded w-48 mb-2"></div>
                      <div className="h-4 bg-slate-200 rounded w-64 mb-3"></div>
                      <div className="h-3 bg-slate-200 rounded w-full mb-1"></div>
                      <div className="h-3 bg-slate-200 rounded w-3/4"></div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        {/* Hero Section with Error */}
        <section className="relative isolate -mt-16 pt-16 bg-gradient-to-r from-red-600 to-red-700">
          <div className="mx-auto max-w-7xl px-4 py-20">
            <div className="text-center text-white">
              <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
                {t.directory.country.notFoundTitle}
              </h1>
              <p className="mt-6 text-xl leading-8 text-red-100">
                {error}
              </p>
            </div>
          </div>
        </section>

        {/* Breadcrumbs */}
        <div className="bg-slate-50 border-b border-slate-200 py-3">
          <div className="mx-auto max-w-7xl px-4">
            <div className="text-sm text-slate-600">
              <Breadcrumbs current={t.directory.country.notFoundTitle} />
            </div>
          </div>
        </div>

        <section className="py-16">
          <div className="mx-auto max-w-7xl px-4 text-center">
           <button
              onClick={() => window.history.back()}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              {t.directory.country.goBack}
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (!country) return null;

  return (
    <div>
      {/* Hero Section */}
      <section
        className="relative isolate -mt-16 overflow-hidden bg-gradient-to-r from-blue-600 to-blue-700 bg-cover bg-center"
        style={content.hero_image ? { backgroundImage: `linear-gradient(90deg, rgba(7, 28, 86, 0.88), rgba(12, 66, 154, 0.68)), url(${content.hero_image})` } : undefined}
      >
        <div className="mx-auto max-w-7xl px-4 py-20">
          <div className="text-center text-white">
            {editable("title", content.title || country.localized_name || country.name, "text-4xl font-bold tracking-tight sm:text-5xl", "h1")}
            <div className="mt-6 text-xl leading-8 text-blue-100">
            {editable("subtitle", content.subtitle || format(t.directory.country.heroSubtitle, { country: country.localized_name || country.name }), "text-xl leading-8 text-blue-100", "p", true)}
            {content.cta_label && (editMode ? (
              <div className="mt-7 inline-flex rounded-md bg-white px-4 py-2 text-sm font-semibold text-blue-800">
                {editable("cta_label", content.cta_label, "", "span")}
              </div>
            ) : (
              <UserSuppliedLink href={content.cta_href || `/${lang}/list-your-business`} className="mt-7 inline-flex rounded-md bg-white px-4 py-2 text-sm font-semibold text-blue-800 shadow-sm hover:bg-blue-50">
                {content.cta_label}
              </UserSuppliedLink>
            ))}
            </div>
            {businesses && (
              <div className="mt-4 text-blue-100">
                {businesses.total > 0 ? (
                  <span>
                    {format(t.directory.country.totalFound, {
                      count: businesses.total,
                    })}
                  </span>
                ) : (
                  <span>{t.directory.country.noneListed}</span>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Breadcrumbs */}
      <div className="bg-slate-50 border-b border-slate-200 py-3">
        <div className="mx-auto max-w-7xl px-4">
          <div className="text-sm text-slate-600">
            <Breadcrumbs current={country.name} />
          </div>
        </div>
      </div>

      <DirectorySidebarLayout sidebar={(
        <div className="space-y-5">
          <section className="rounded-xl border border-blue-200 bg-blue-50 p-5">
            <h2 className="text-lg font-bold text-slate-900">{landingCopy.publishBusiness}</h2>
            <p className="mt-2 text-sm leading-6 text-slate-700">{landingCopy.publishBusinessBody}</p>
            <Link href={localizedPath(lang, "list_business_free")} className="mt-4 inline-flex rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">{landingCopy.publishCta}</Link>
          </section>
        </div>
      )}>
        {spotlightBusinesses.length > 0 && (
          <section className="pt-8" aria-labelledby="claimed-spotlight-heading">
            <DirectoryBusinessSections
              businesses={spotlightBusinesses}
              view="grid"
              lang={lang}
              claimedOnly
              claimedTitle={`Businesses in ${country.localized_name || country.name}`}
              alignClaimedStart
            />
          </section>
        )}
        {content.intro && (
          <section className="pt-8">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              {editable("intro", content.intro, "text-base leading-7 text-slate-700", "p", true)}
            </div>
          </section>
        )}
        <ScopedPopularCategoriesSection lang={lang} countrySlug={countryPath} />
        <CountryCityDiscoverySection lang={lang} countrySlug={countryPath} />
        {paidWebsites.length > 0 && (
          <section className="pt-8" aria-labelledby="featured-websites-heading">
            <h2 id="featured-websites-heading" className="mb-4 text-2xl font-bold text-slate-900">{landingCopy.paidWebsites}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {paidWebsites.map((business: any) => (
                <Link key={business.id} href={`/${lang}/generated/${business.premium_sidebar._website.published_snapshot.website_slug}`} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-300 hover:shadow-md">
                  <h3 className="font-semibold text-slate-900">{business.name}</h3>
                  <p className="mt-1 text-sm text-slate-600">{business.category?.localized_name || business.category?.name}</p>
                  <span className="mt-3 inline-flex text-sm font-semibold text-blue-700">{landingCopy.viewWebsite}</span>
                </Link>
              ))}
            </div>
          </section>
        )}
        {categoryGroups.length > 0 && (
          <section className="pt-8" aria-labelledby="country-categories-heading">
            <h2 id="country-categories-heading" className="mb-6 text-2xl font-bold text-slate-900">{landingCopy.exploreCategories}</h2>
            <div className="space-y-8">
              {categoryGroups.map(([categorySlug, group]) => {
                const { category, businesses: categoryBusinesses } = group;
                return (
                  <section key={categorySlug} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <h3 className="text-xl font-bold text-slate-900">{category.localized_name || category.name}</h3>
                      <Link href={localizedCountryCategoryPath(lang, countryPath, category.localized_slug || category.slug)} className="text-sm font-semibold text-blue-700 hover:underline">{landingCopy.popularCategories}</Link>
                    </div>
                    <DirectoryBusinessSections businesses={categoryBusinesses} view="grid" lang={lang} excludeIds={spotlightIds} />
                  </section>
                );
              })}
            </div>
          </section>
        )}
        {/* Popular Business Types */}
        {categoryCounts.length > 0 && (
          <section className="py-8">
            <div className="w-full">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <h2 className="text-2xl font-semibold text-gray-900">
                {format(t.directory.country.popularTypesTitle, { country: country.name })}
              </h2>
              {selectedCategory && (
                <button
                  onClick={handleClearCategory}
                  className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                >
                  {t.directory.country.popularTypesClearFilter}
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {(showAllTypes ? categoryCounts : categoryCounts.slice(0, 12)).map((category) => (
                <button
                  key={category.key}
                  type="button"
                  onClick={() => handleCategorySelect(category.key)}
                  className={`group text-left rounded-lg bg-white border p-3 transition-all duration-200 hover:border-blue-300 hover:shadow-sm ${
                    selectedCategory.toLowerCase() === category.key.toLowerCase()
                      ? "border-blue-400 bg-blue-50"
                      : "border-gray-200"
                  }`}
                >
                  <div className="text-sm font-medium text-gray-900 mb-1 line-clamp-2">
                    {category.label}
                  </div>
                  <div className="text-xs text-gray-500">
                    {format(t.directory.country.businessesLabel, {
                      count: category.count,
                    })}
                  </div>
                </button>
              ))}
            </div>
            {categoryCounts.length > 12 && (
              <div className="mt-4">
                <button
                  onClick={() => setShowAllTypes((prev) => !prev)}
                  className="text-sm font-semibold text-blue-600 hover:text-blue-700"
                >
                  {showAllTypes
                    ? t.directory.country.popularTypesViewLess
                    : t.directory.country.popularTypesViewAll}
                </button>
              </div>
            )}
            </div>
          </section>
        )}

        {/* Inline Ad */}
        <div className="py-8">
          <div className="w-full">
            <AdPlaceholder variant="inline" />
          </div>
        </div>

        {/* Main Content */}
        <section className="py-8" ref={listingsRef}>
          <div className="w-full">
          {businesses && directoryBusinesses.length > 0 ? (
            <>
              <div className="mb-6 text-sm text-slate-600">
                {format(t.directory.country.resultsSummary, {
                  start: currentPage * limit + 1,
                  end: Math.min((currentPage + 1) * limit, businesses.total),
                  total: businesses.total,
                })}
              </div>

              <DirectoryBusinessSections
                businesses={directoryBusinesses}
                view="grid"
                lang={lang}
              />

              {!selectedCategory && (
                <div className="mt-6 flex items-center justify-between rounded-lg bg-white px-4 py-3 shadow-sm">
                  <div className="text-sm text-slate-600">
                    {format(t.directory.country.pageLabel, {
                      page: currentPage + 1,
                      total: Math.max(1, Math.ceil(businesses.total / limit)),
                    })}
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={handlePrevPage}
                      disabled={currentPage === 0}
                      className="rounded border border-slate-300 px-3 py-1 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-white"
                    >
                      {t.directory.country.previous}
                    </button>
                    <button
                      onClick={handleNextPage}
                      disabled={(currentPage + 1) * limit >= businesses.total}
                      className="rounded border border-slate-300 px-3 py-1 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-white"
                    >
                      {t.directory.country.next}
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="rounded-lg bg-white p-8 text-center shadow-sm">
              <div className="text-slate-400">
                <svg
                  className="mx-auto h-12 w-12"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
                  />
                </svg>
              </div>
              <h3 className="mt-4 text-lg font-medium text-slate-900">
                {t.directory.country.noBusinessesTitle}
              </h3>
              <p className="mt-2 text-slate-600">
                {t.directory.country.noBusinessesBody}
              </p>
            </div>
          )}
          </div>
        </section>
      </DirectorySidebarLayout>

      <BlogPostsSlider
        lang={lang}
        countrySlug={country.slug}
        countryName={country.name}
      />
      {toolbar}
    </div>
  );
}
