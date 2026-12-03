"use client";

import { useEffect, useState } from "react";
import Link from "@/components/NavigationLink";
import CategoryCard from "@/components/CategoryCard";
import { fetchCategoriesByLocation, fetchCities, type Category, type City } from "@/lib/api/listings";
import { localizedCityCategoryPath, localizedCityPath, localizedCountryCategoryPath, localizedPath } from "@/lib/localized-routes";
import { useDirectoryCardLayouts } from "@/lib/use-directory-card-layouts";
import { responsiveCardGridStyle } from "@/lib/directory-card-layout";

const COPY: Record<string, { categories: string; cities: string; viewAll: string; businesses: string }> = {
  en: { categories: "Popular categories", cities: "Cities in this country", viewAll: "View all categories", businesses: "businesses" },
  pt: { categories: "Categorias populares", cities: "Cidades neste país", viewAll: "Ver todas as categorias", businesses: "negócios" },
  nl: { categories: "Populaire categorieën", cities: "Steden in dit land", viewAll: "Alle categorieën bekijken", businesses: "bedrijven" },
  fr: { categories: "Catégories populaires", cities: "Villes de ce pays", viewAll: "Voir toutes les catégories", businesses: "entreprises" },
  de: { categories: "Beliebte Kategorien", cities: "Städte in diesem Land", viewAll: "Alle Kategorien anzeigen", businesses: "Unternehmen" },
  es: { categories: "Categorías populares", cities: "Ciudades de este país", viewAll: "Ver todas las categorías", businesses: "negocios" },
};

function copy(lang: string) {
  return COPY[lang] || COPY.en;
}

function categoryHref(lang: string, category: Category, scope: { countrySlug?: string; citySlug?: string }) {
  const categorySlug = category.localized_slug || category.slug;
  const parentSlug = category.parent_localized_slug || category.parent_slug || undefined;
  if (scope.citySlug && scope.countrySlug) {
    return localizedCityCategoryPath(lang, scope.countrySlug, scope.citySlug, parentSlug || categorySlug, parentSlug ? categorySlug : undefined);
  }
  if (scope.countrySlug) {
    return localizedCountryCategoryPath(lang, scope.countrySlug, parentSlug || categorySlug, parentSlug ? categorySlug : undefined);
  }
  return undefined;
}

export function ScopedPopularCategoriesSection({
  lang,
  countrySlug,
  citySlug,
  townSlug,
}: { lang: string; countrySlug?: string; citySlug?: string; townSlug?: string }) {
  const [categories, setCategories] = useState<Category[] | null>(null);
  const labels = copy(lang);

  useEffect(() => {
    let cancelled = false;
    fetchCategoriesByLocation(countrySlug, citySlug, lang, townSlug)
      .then((result) => { if (!cancelled) setCategories(result.slice(0, 12)); })
      .catch(() => { if (!cancelled) setCategories([]); });
    return () => { cancelled = true; };
  }, [countrySlug, citySlug, lang, townSlug]);

  if (!categories?.length) return null;
  const scope = { countrySlug, citySlug };
  return (
    <section className="pt-8" aria-labelledby="scoped-popular-categories-heading">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <h2 id="scoped-popular-categories-heading" className="text-2xl font-bold text-slate-900">{labels.categories}</h2>
        <Link href={localizedPath(lang, "categories")} className="text-sm font-semibold text-blue-700 hover:underline">{labels.viewAll}</Link>
      </div>
      <div className="grid auto-rows-fr gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {categories.map((category) => <CategoryCard key={category.id} category={category} lang={lang} href={categoryHref(lang, category, scope)} />)}
      </div>
    </section>
  );
}

export function CountryCityDiscoverySection({ lang, countrySlug }: { lang: string; countrySlug: string }) {
  const [cities, setCities] = useState<(City & { business_count?: number })[] | null>(null);
  const layout = useDirectoryCardLayouts().country_cities;
  const labels = copy(lang);

  useEffect(() => {
    let cancelled = false;
    fetchCities(countrySlug, lang)
      .then((result) => {
        const sorted = [...result].sort((a, b) => (Number((b as any).business_count) || 0) - (Number((a as any).business_count) || 0) || (a.localized_name || a.name).localeCompare(b.localized_name || b.name));
        if (!cancelled) setCities(sorted.slice(0, 12));
      })
      .catch(() => { if (!cancelled) setCities([]); });
    return () => { cancelled = true; };
  }, [countrySlug, lang]);

  if (!cities?.length) return null;
  return (
    <section className="pt-8" aria-labelledby="country-city-discovery-heading">
      <h2 id="country-city-discovery-heading" className="mb-5 text-2xl font-bold text-slate-900">{labels.cities}</h2>
      <div className="grid" style={responsiveCardGridStyle(layout)}>
        {cities.map((city) => <Link key={city.id} href={localizedCityPath(lang, countrySlug, city.localized_slug || city.slug)} style={{ minHeight: layout.min_height, padding: layout.padding }} className="min-w-0 rounded-lg border border-slate-200 bg-white shadow-sm transition hover:border-blue-300 hover:shadow-md">
          <span className="block font-semibold text-slate-900">{city.localized_name || city.name}</span>
          <span className="mt-1 block text-sm text-slate-500">{Number(city.business_count || 0).toLocaleString()} {labels.businesses}</span>
        </Link>)}
      </div>
    </section>
  );
}
