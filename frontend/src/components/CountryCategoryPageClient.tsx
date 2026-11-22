"use client";

import { useEffect, useState } from "react";
import Link from "@/components/NavigationLink";
import { translations, useTranslations } from "@/i18n/translations";
import { countryCategoryCopy } from "@/lib/country-category-copy";
import {
  fetchBusinesses,
  fetchCountryCategoryCityGroups,
  type BusinessSearchResult,
  type CountryCategoryCityGroupsResult,
  type Category,
  type Country,
} from "@/lib/api/listings";
import BusinessCard from "@/components/BusinessCard";
import DirectoryBusinessList from "@/components/DirectoryBusinessList";
import DirectoryBusinessSections from "@/components/DirectoryBusinessSections";
import DirectoryViewToggle, { type DirectoryView } from "@/components/DirectoryViewToggle";
import { localizedCityCategoryPath } from "@/lib/localized-routes";
import type { ReactNode } from "react";

function format(template: string, values: Record<string, string | number>) {
  return Object.entries(values).reduce(
    (result, [key, value]) => result.replace(new RegExp(`\\{${key}\\}`, "g"), String(value)),
    template,
  );
}

export default function CountryCategoryPageClient({
  lang,
  country,
  category,
  listingCount,
  citySlug,
  initialBusinesses,
  initialCityGroups,
  serverResults,
}: {
  lang: string;
  country: Country;
  category: Category;
  listingCount: number;
  citySlug?: string;
  initialBusinesses?: BusinessSearchResult | null;
  initialCityGroups?: CountryCategoryCityGroupsResult | null;
  serverResults?: ReactNode;
}) {
  const t = useTranslations(lang);
  const directory = t.directory ?? translations.en.directory;
  const categoriesText = directory.categories ?? translations.en.directory.categories;
  const copy = countryCategoryCopy(category, country, lang);
  const countryName = copy.countryName;
  const categoryName = copy.categoryName;
  const [businesses, setBusinesses] = useState<BusinessSearchResult | null>(initialBusinesses || null);
  const [cityGroups, setCityGroups] = useState<CountryCategoryCityGroupsResult | null>(initialCityGroups || null);
  const [view, setView] = useState<DirectoryView>("grid");
  const [loading, setLoading] = useState(!initialBusinesses && !initialCityGroups);
  const limit = 24;

  useEffect(() => {
    if (initialBusinesses || initialCityGroups) return;
    let cancelled = false;
      const request = citySlug
        ? fetchBusinesses({ country: country.slug, city: citySlug, category: category.slug, include_children: !category.parent_id, limit })
        : fetchCountryCategoryCityGroups(country.slug, category.slug, lang);
      request.then((result) => {
        if (cancelled) return;
        if (citySlug) setBusinesses(result as BusinessSearchResult);
        else setCityGroups(result as CountryCategoryCityGroupsResult);
      })
      .catch(() => {
        if (!cancelled) setBusinesses({ total: 0, limit, offset: 0, results: [] });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [country.slug, citySlug, category.slug, category.parent_id, lang, initialBusinesses, initialCityGroups]);

  useEffect(() => {
    const saved = window.localStorage.getItem("listacrosseu-directory-view");
    if (saved === "grid" || saved === "list") setView(saved);
  }, []);

  function changeView(nextView: DirectoryView) {
    setView(nextView);
    window.localStorage.setItem("listacrosseu-directory-view", nextView);
  }

  const results = businesses?.results || [];
  const groups = cityGroups?.cities || [];
  const title = copy.title.replace(" | ListAcross EU", "");
  const subtitle = format(categoriesText.heroCount, {
    count: (businesses?.total ?? listingCount).toLocaleString(),
    category: categoryName,
  });

  return (
    <div className="bg-slate-50">
      <section className="relative isolate -mt-16 bg-gradient-to-r from-purple-700 to-blue-700 pt-16 text-white">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <p className="text-sm font-semibold uppercase tracking-wide text-purple-100">{countryName}</p>
          <h1 className="mt-3 text-3xl font-bold sm:text-5xl">{title}</h1>
          <p className="mt-4 text-lg text-purple-100">{subtitle}</p>
          <Link
            href={`/${lang}/search?country=${encodeURIComponent(country.slug)}&category=${encodeURIComponent(category.slug)}`}
            className="mt-7 inline-flex rounded-md bg-white px-4 py-2 text-sm font-semibold text-purple-800 shadow-sm hover:bg-purple-50"
          >
            {categoriesText.advancedSearch}
          </Link>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12">
        <div className="mb-8 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="leading-7 text-slate-700">
            {copy.intro}
          </p>
        </div>

        {loading ? (
          <div className="rounded-xl bg-white p-8 text-sm text-slate-500">{categoriesText.loading}</div>
        ) : citySlug && results.length > 0 ? (
          <>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl font-bold text-slate-900">
                {format(categoriesText.resultsTitle, { category: categoryName })}
              </h2>
              <DirectoryViewToggle value={view} onChange={changeView} />
            </div>
            <DirectoryBusinessSections businesses={results} view={view} lang={lang} />
          </>
        ) : serverResults ? (
          serverResults
        ) : !citySlug && groups.length > 0 ? (
          <>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl font-bold text-slate-900">
                {format(categoriesText.resultsTitle, { category: categoryName })}
              </h2>
              <DirectoryViewToggle value={view} onChange={changeView} />
            </div>
            <div className="space-y-12">
              {groups.map((group) => {
                const cityName = group.city.localized_name || group.city.name;
                const cityCategoryPath = localizedCityCategoryPath(
                  lang,
                  country.localized_slug || country.slug,
                  group.city.localized_slug || group.city.slug,
                  category.parent_id ? category.parent_localized_slug || category.parent_slug || "" : category.localized_slug || category.slug,
                  category.parent_id ? category.localized_slug || category.slug : undefined,
                );
                return (
                  <section key={group.city.id} aria-labelledby={`city-${group.city.id}-heading`}>
                    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <h3 id={`city-${group.city.id}-heading`} className="text-2xl font-bold text-slate-900">{cityName}</h3>
                        <p className="text-sm text-slate-500">{group.total.toLocaleString()} {categoryName.toLocaleLowerCase(lang)}</p>
                      </div>
                      <Link href={cityCategoryPath} className="text-sm font-semibold text-purple-700 hover:text-purple-900">
                        {copy.cityGroups.viewAll(categoryName, cityName)}
                      </Link>
                    </div>
                    <div className="space-y-8">
                      {group.claimed_results.length > 0 && <section aria-label={copy.cityGroups.claimed}>
                        <h4 className="mb-4 text-lg font-semibold text-slate-900">{copy.cityGroups.claimed}</h4>
                        {view === "grid" ? <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">{group.claimed_results.map((business) => <BusinessCard key={business.id} business={business as any} lang={lang} />)}</div> : <DirectoryBusinessList businesses={group.claimed_results} lang={lang} />}
                      </section>}
                      {group.ordinary_results.length > 0 && <section aria-label={copy.cityGroups.ordinary}>
                        <h4 className="mb-4 text-lg font-semibold text-slate-900">{copy.cityGroups.ordinary}</h4>
                        {view === "grid" ? <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">{group.ordinary_results.map((business) => <BusinessCard key={business.id} business={business as any} lang={lang} />)}</div> : <DirectoryBusinessList businesses={group.ordinary_results} lang={lang} />}
                      </section>}
                    </div>
                  </section>
                );
              })}
            </div>
          </>
        ) : (
          <div className="rounded-xl bg-white p-10 text-center shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">{categoriesText.noBusinessesTitle}</h2>
            <p className="mt-2 text-slate-600">{categoriesText.noBusinessesBody}</p>
          </div>
        )}
      </section>
    </div>
  );
}
