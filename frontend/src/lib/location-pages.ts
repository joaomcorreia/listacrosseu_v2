import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import { localizedCityCategoryPath, localizedCityPath, localizedCountryCategoryPath, localizedCountryPath } from "@/lib/localized-routes";

function comparable(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function matchesLocalizedValue(value: string, candidates: Array<string | undefined | null>): boolean {
  const target = comparable(value);
  return candidates.some((candidate) => candidate && comparable(candidate) === target);
}

export function matchesCategoryValue(value: string, candidates: Array<string | undefined | null>): boolean {
  if (matchesLocalizedValue(value, candidates)) return true;
  const singular = comparable(value).replace(/s$/, "");
  return singular.length > 2 && candidates.some((candidate) => candidate && comparable(candidate) === singular);
}

export type LocationCountry = {
  id: number;
  name: string;
  slug: string;
  code?: string;
  localized_name?: string;
  localized_slug?: string;
  business_count?: number;
};

export type LocationCity = {
  id: number;
  name: string;
  slug: string;
  localized_name?: string;
  localized_slug?: string;
  businessCount?: number;
  country?: LocationCountry;
};

export type LocationCategory = {
  id: number;
  name: string;
  slug: string;
  localized_name?: string;
  localized_slug?: string;
  parent_id?: number | null;
  parent_slug?: string | null;
  parent_localized_slug?: string | null;
};

async function fetchList<T>(path: string): Promise<T[]> {
  const response = await fetch(`${INTERNAL_BACKEND_URL}${path}`, { cache: "no-store" });
  if (!response.ok) return [];
  return response.json() as Promise<T[]>;
}

export async function findCountry(value: string, lang: string): Promise<LocationCountry | null> {
  const countries = await fetchList<LocationCountry>(`/api/listings/countries/?lang=${encodeURIComponent(lang)}`);
  return countries.find((item) => matchesLocalizedValue(value, [item.slug, item.localized_slug, item.name, item.localized_name, item.code])) || null;
}

export async function findCity(value: string, lang: string, country?: LocationCountry | null): Promise<LocationCity | null> {
  const cities = await fetchList<LocationCity>(`/api/listings/cities/?lang=${encodeURIComponent(lang)}`);
  return cities.find((item) =>
    matchesLocalizedValue(value, [item.slug, item.localized_slug, item.name, item.localized_name]) &&
    (!country || item.country?.id === country.id || item.country?.slug === country.slug),
  ) || null;
}

export async function findCategory(value: string, lang: string): Promise<LocationCategory | null> {
  const categories = await fetchList<LocationCategory>(`/api/listings/categories/?lang=${encodeURIComponent(lang)}`);
  return categories.find((item) => matchesCategoryValue(value, [item.slug, item.localized_slug, item.name, item.localized_name])) || null;
}

const CITY_CATEGORY_ALIAS_CONNECTORS: Record<string, string[]> = {
  en: ["in"],
  pt: ["em", "na", "no"],
  nl: ["in"],
  fr: ["a", "en"],
  de: ["in"],
  es: ["en"],
};

/**
 * Resolve older one-segment SEO phrases such as
 * `/pt/restaurantes-em-antuerpia` to the data-backed city/category route.
 *
 * These aliases are intentionally resolved from the current localized City and
 * Category APIs. They do not create CMS records or duplicate directory data.
 */
export async function resolveLocalizedCityCategoryAlias(value: string, lang: string) {
  const [cities, categories] = await Promise.all([
    fetchList<LocationCity>(`/api/listings/cities/?lang=${encodeURIComponent(lang)}`),
    fetchList<LocationCategory>(`/api/listings/categories/?lang=${encodeURIComponent(lang)}`),
  ]);
  const connectors = CITY_CATEGORY_ALIAS_CONNECTORS[lang] || CITY_CATEGORY_ALIAS_CONNECTORS.en;
  const target = comparable(value);

  for (const category of categories) {
    // Localized SEO aliases are often authored from the displayed category
    // and city names, not from a translated slug. Resolve all existing
    // canonical/localized identifiers before deciding that an alias is
    // unknown; no CMS record or directory data is created here.
    const categoryValues = [category.localized_slug, category.slug, category.localized_name, category.name].filter(Boolean) as string[];
    for (const city of cities) {
      const cityValues = [city.localized_slug, city.slug, city.localized_name, city.name].filter(Boolean) as string[];
      if (connectors.some((connector) => categoryValues.some((categoryValue) => cityValues.some((cityValue) => comparable(`${categoryValue} ${connector} ${cityValue}`) === target)))) {
        if (!city.country) continue;
        return { kind: "city-category" as const, country: city.country, city, category, hierarchical: false, legacy: false };
      }
    }
  }
  return null;
}

export async function resolveLocationPath(parts: string[], lang: string) {
  if (parts.length < 1 || parts.length > 5) return null;
  const country = await findCountry(parts[0], lang);
  if (!country) return null;
  if (parts.length === 1) return { kind: "country" as const, country };
  if (parts[1] === "categories" || parts[1] === "categorias" || parts[1] === "categorieen" || parts[1] === "categories" || parts[1] === "kategorien") {
    if (parts.length !== 3 && parts.length !== 4) return null;
    const category = await findCategory(parts[parts.length - 1], lang);
    if (!category) return null;
    if (parts.length === 4 && (category.parent_localized_slug || category.parent_slug) !== parts[2]) return null;
    return category ? { kind: "country-category" as const, country, category, hierarchical: parts.length === 4, legacy: parts.length === 3 && Boolean(category.parent_id) } : null;
  }
  const city = await findCity(parts[1], lang, country);
  if (!city) return null;
  if (parts.length === 2) return { kind: "city" as const, country, city };
  if ((parts.length === 4 || parts.length === 5) && ["categories", "categorias", "categorieen", "kategorien"].includes(parts[2])) {
    const category = await findCategory(parts[parts.length - 1], lang);
    if (!category) return null;
    if (parts.length === 5 && (category.parent_localized_slug || category.parent_slug) !== parts[3]) return null;
    return { kind: "city-category" as const, country, city, category, hierarchical: parts.length === 5, legacy: parts.length === 4 && Boolean(category.parent_id) };
  }
  return null;
}

export async function localizedLocationAlternates(location: Awaited<ReturnType<typeof resolveLocationPath>>) {
  if (!location) return {};
  const languages = ["en", "pt", "nl", "fr", "de", "es"];
  const entries = await Promise.all(languages.map(async (language) => {
    const country = (await fetchList<LocationCountry>(`/api/listings/countries/?lang=${language}`)).find((item) => item.id === location.country.id);
    if (!country) return null;
    const countrySlug = country.localized_slug || country.slug;
    if (location.kind === "country") return [language, localizedCountryPath(language, countrySlug)] as const;
    const city = (location.kind === "city" || location.kind === "city-category")
      ? (await fetchList<LocationCity>(`/api/listings/cities/?lang=${language}`)).find((item) => item.id === location.city.id)
      : null;
    const category = (location.kind === "country-category" || location.kind === "city-category")
      ? (await fetchList<LocationCategory>(`/api/listings/categories/?lang=${language}`)).find((item) => item.id === location.category.id)
      : null;
    if (location.kind === "city" && city) return [language, localizedCityPath(language, countrySlug, city.localized_slug || city.slug)] as const;
    if (location.kind === "country-category" && category) return [language, localizedResolvedCategoryPath(language, countrySlug, category)] as const;
    if (location.kind === "city-category" && city && category) return [language, localizedResolvedCityCategoryPath(language, countrySlug, city.localized_slug || city.slug, category)] as const;
    return null;
  }));
  return Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => Boolean(entry)));
}

export function localizedResolvedCategoryPath(lang: string, countrySlug: string, category: LocationCategory) {
  const canonicalSlug = lang === "en" ? category.slug : (category.localized_slug || category.slug);
  return category.parent_id
    ? localizedCountryCategoryPath(lang, countrySlug, category.parent_localized_slug || category.parent_slug || "", canonicalSlug)
    : localizedCountryCategoryPath(lang, countrySlug, canonicalSlug);
}

export function localizedResolvedCityCategoryPath(lang: string, countrySlug: string, citySlug: string, category: LocationCategory) {
  const canonicalSlug = lang === "en" ? category.slug : (category.localized_slug || category.slug);
  return category.parent_id
    ? localizedCityCategoryPath(lang, countrySlug, citySlug, category.parent_localized_slug || category.parent_slug || "", canonicalSlug)
    : localizedCityCategoryPath(lang, countrySlug, citySlug, canonicalSlug);
}
