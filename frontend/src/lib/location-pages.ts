import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import { canonicalLocalizedLocationPath, matchesLocalizedRouteValue, comparableRouteValue } from "@/lib/localized-routes";
import { normalizeLang } from "@/lib/lang";
import { discardFetchResponseBody } from "@/lib/discard-fetch-response-body";

function comparable(value: string): string {
  return comparableRouteValue(value);
}

export function matchesLocalizedValue(value: string, candidates: Array<string | undefined | null>): boolean {
  return matchesLocalizedRouteValue(value, candidates);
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
  if (!response.ok) {
    await discardFetchResponseBody(response);
    return [];
  }
  return response.json() as Promise<T[]>;
}

const ROUTE_LANGUAGES = ["en", "pt", "de", "nl", "fr", "es"];

async function findAcrossLocalizedLists<T extends { id: number }>(
  lang: string,
  load: (language: string) => Promise<T[]>,
  matches: (item: T) => boolean,
): Promise<T | null> {
  const preferred = await load(normalizeLang(lang));
  const direct = preferred.find(matches);
  if (direct) return direct;
  const remaining = ROUTE_LANGUAGES.filter((language) => language !== normalizeLang(lang));
  const lists = await Promise.all(remaining.map(load));
  const match = lists.flat().find(matches);
  if (!match) return null;
  return preferred.find((item) => item.id === match.id) || match;
}

export async function findCountry(value: string, lang: string): Promise<LocationCountry | null> {
  return findAcrossLocalizedLists(
    lang,
    (language) => fetchList<LocationCountry>(`/api/listings/countries/?lang=${encodeURIComponent(language)}`),
    (item) => matchesLocalizedValue(value, [item.slug, item.localized_slug, item.name, item.localized_name, item.code]),
  );
}

export async function findCity(value: string, lang: string, country?: LocationCountry | null): Promise<LocationCity | null> {
  return findAcrossLocalizedLists(
    lang,
    (language) => fetchList<LocationCity>(`/api/listings/cities/?${new URLSearchParams({ lang: language, ...(country ? { country: country.code || country.slug } : {}) })}`),
    (item) => matchesLocalizedValue(value, [item.slug, item.localized_slug, item.name, item.localized_name]) &&
      (!country || item.country?.id === country.id || item.country?.slug === country.slug),
  );
}

export async function findCategory(value: string, lang: string): Promise<LocationCategory | null> {
  return findAcrossLocalizedLists(
    lang,
    (language) => fetchList<LocationCategory>(`/api/listings/categories/?lang=${encodeURIComponent(language)}`),
    (item) => matchesCategoryValue(value, [item.slug, item.localized_slug, item.name, item.localized_name]),
  );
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
    const [countryList, cityList, categoryList] = await Promise.all([
      fetchList<LocationCountry>(`/api/listings/countries/?lang=${language}`),
      location.kind === "city" || location.kind === "city-category"
        ? fetchList<LocationCity>(`/api/listings/cities/?${new URLSearchParams({ lang: language, country: location.country.code || location.country.slug })}`)
        : Promise.resolve([] as LocationCity[]),
      location.kind === "country-category" || location.kind === "city-category"
        ? fetchList<LocationCategory>(`/api/listings/categories/?lang=${language}`)
        : Promise.resolve([] as LocationCategory[]),
    ]);
    const country = countryList.find((item) => item.id === location.country.id);
    if (!country) return null;
    const countrySlug = country.localized_slug || country.slug;
    const city = (location.kind === "city" || location.kind === "city-category")
      ? cityList.find((item) => item.id === location.city.id)
      : null;
    const category = (location.kind === "country-category" || location.kind === "city-category")
      ? categoryList.find((item) => item.id === location.category.id)
      : null;
    if ((location.kind === "city" || location.kind === "city-category") && !city) return null;
    if ((location.kind === "country-category" || location.kind === "city-category") && !category) return null;
    const categorySlug = category ? (language === "en" ? category.slug : category.localized_slug || category.slug) : undefined;
    const parentCategorySlug = category?.parent_id
      ? (language === "en" ? category.parent_slug || undefined : category.parent_localized_slug || category.parent_slug || undefined)
      : undefined;
    const path = canonicalLocalizedLocationPath(language, {
      countrySlug,
      citySlug: city ? city.localized_slug || city.slug : undefined,
      categorySlug,
      parentCategorySlug,
    });
    return [language, path] as const;
  }));
  return Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => Boolean(entry)));
}

export function localizedResolvedCategoryPath(lang: string, countrySlug: string, category: LocationCategory) {
  const canonicalSlug = lang === "en" ? category.slug : (category.localized_slug || category.slug);
  return canonicalLocalizedLocationPath(lang, {
    countrySlug,
    categorySlug: canonicalSlug,
    parentCategorySlug: category.parent_id ? (category.parent_localized_slug || category.parent_slug || "") : undefined,
  });
}

export function localizedResolvedCityCategoryPath(lang: string, countrySlug: string, citySlug: string, category: LocationCategory) {
  const canonicalSlug = lang === "en" ? category.slug : (category.localized_slug || category.slug);
  return canonicalLocalizedLocationPath(lang, {
    countrySlug,
    citySlug,
    categorySlug: canonicalSlug,
    parentCategorySlug: category.parent_id ? (category.parent_localized_slug || category.parent_slug || "") : undefined,
  });
}
