import { fetchBusinessDetail } from '@/lib/api';
import { fetchCategories, fetchCities, fetchCountries, type Category, type City, type Country } from '@/lib/api/listings';
import { normalizeLang, SUPPORTED_LANGS } from '@/lib/lang';
import {
  canonicalLocalizedLocationPath,
  comparableRouteValue,
  LOCALIZED_ROUTE_SEGMENTS,
  localizedPath,
  matchesLocalizedRouteValue,
  switchLocalizedPath,
} from '@/lib/localized-routes';

type LocalizedLists = {
  countries: Map<string, Country[]>;
  cities: Map<string, City[]>;
  categories: Map<string, Category[]>;
};

function categorySegment(language: string) {
  return LOCALIZED_ROUTE_SEGMENTS[normalizeLang(language)].categories;
}

function isCategorySegment(value: string) {
  return SUPPORTED_LANGS.some((language) => categorySegment(language) === value);
}

function isBusinessSegment(value: string) {
  return SUPPORTED_LANGS.some((language) => LOCALIZED_ROUTE_SEGMENTS[language].business === value);
}

function isCityIndexSegment(value: string) {
  return SUPPORTED_LANGS.some((language) => LOCALIZED_ROUTE_SEGMENTS[language].cities === value);
}

function localizedEntity<T extends { id: number }>(lists: Map<string, T[]>, id: number, language: string): T | null {
  return lists.get(language)?.find((item) => item.id === id) || null;
}

function targetCountrySlug(country: Country) {
  return country.localized_slug || country.slug;
}

function targetCategorySlug(category: Category, language: string) {
  return language === 'en' ? category.slug : category.localized_slug || category.slug;
}

function targetParentCategorySlug(category: Category, language: string) {
  if (!category.parent_id) return undefined;
  return language === 'en' ? category.parent_slug || undefined : category.parent_localized_slug || category.parent_slug || undefined;
}

async function loadLocalizedLists(country?: Country): Promise<LocalizedLists> {
  const [countryEntries, cityEntries, categoryEntries] = await Promise.all([
    Promise.all(SUPPORTED_LANGS.map(async (language) => [language, await fetchCountries(language)] as const)),
    country === undefined
      ? Promise.resolve([] as Array<readonly [string, City[]]>)
      : Promise.all(SUPPORTED_LANGS.map(async (language) => [language, await fetchCities(country.code || country.slug, language)] as const)),
    Promise.all(SUPPORTED_LANGS.map(async (language) => [language, await fetchCategories(language)] as const)),
  ]);
  return {
    countries: new Map(countryEntries),
    cities: new Map(cityEntries),
    categories: new Map(categoryEntries),
  };
}

function findLocalizedIdentity<T extends { id: number }>(
  lists: Map<string, T[]>,
  value: string,
  candidates: (item: T) => Array<string | undefined | null>,
): T | null {
  for (const language of SUPPORTED_LANGS) {
    const found = lists.get(language)?.find((item) => matchesLocalizedRouteValue(value, candidates(item)));
    if (found) return found;
  }
  return null;
}

function categoryMatches(value: string, category: Category) {
  const values = [category.slug, category.localized_slug, category.name, category.localized_name];
  if (matchesLocalizedRouteValue(value, values)) return true;
  const singular = comparableRouteValue(value).replace(/s$/, '');
  return singular.length > 2 && values.some((candidate) => candidate && comparableRouteValue(candidate).replace(/s$/, '') === singular);
}

async function businessTargetPath(slug: string, targetLanguage: string, countryId?: number, cityId?: number): Promise<string | null> {
  try {
    const business = await fetchBusinessDetail({ slug, lang: targetLanguage, countryId, cityId });
    return business.canonical_path?.startsWith(`/${targetLanguage}/`) ? business.canonical_path : null;
  } catch {
    return null;
  }
}

/** Resolve a platform-language switch through localized entity identities and canonical routes. */
export async function resolveCanonicalLocalizedUrl(pathname: string, targetLanguage: string): Promise<string> {
  const target = normalizeLang(targetLanguage);
  const parts = pathname.split('/').filter(Boolean);
  const route = parts.slice(1);
  if (!route.length) return localizedPath(target, 'home');

  // A city directory has a translated route segment and a translated city slug.
  if (route.length === 2 && isCityIndexSegment(route[0])) {
    const cityLists = new Map<string, City[]>();
    for (const language of SUPPORTED_LANGS) {
      cityLists.set(language, await fetchCities(undefined, language));
    }
    const identity = findLocalizedIdentity(cityLists, route[1], (item) => [item.slug, item.localized_slug, item.name, item.localized_name]);
    const localized = identity && localizedEntity(cityLists, identity.id, target);
    if (localized) return localizedPath(target, 'cities') + `/${localized.localized_slug || localized.slug}`;
  }

  // A global category detail has no country/city identity in its path.
  if (route.length === 2 && SUPPORTED_LANGS.some((language) => LOCALIZED_ROUTE_SEGMENTS[language].categories === route[0])) {
    const lists = await loadLocalizedLists();
    const identity = findLocalizedIdentity(lists.categories, route[1], (item) => [item.slug, item.localized_slug, item.name, item.localized_name]);
    const localized = identity && localizedEntity(lists.categories, identity.id, target);
    if (localized) return localizedPath(target, 'category', { categorySlug: targetCategorySlug(localized, target) });
  }

  // Location-first country, city, country-category and city-category routes.
  const countryLists = new Map<string, Country[]>();
  await Promise.all(SUPPORTED_LANGS.map(async (language) => countryLists.set(language, await fetchCountries(language))));
  const countryIdentity = findLocalizedIdentity(countryLists, route[0], (item) => [item.slug, item.localized_slug, item.name, item.localized_name, item.code]);
  const country = countryIdentity && localizedEntity(countryLists, countryIdentity.id, target);
  if (countryIdentity && country) {
    const countrySlug = targetCountrySlug(country);
    if (route.length === 1) return canonicalLocalizedLocationPath(target, { countrySlug });

    const structureIndex = route.findIndex((part) => isCategorySegment(part));
    if (structureIndex === 1 && route.length >= 3) {
      const lists = await loadLocalizedLists();
      const categoryIdentity = findLocalizedIdentity(lists.categories, route[route.length - 1], (item) => [categoryMatches(route[route.length - 1], item) ? route[route.length - 1] : '']);
      const category = categoryIdentity && localizedEntity(lists.categories, categoryIdentity.id, target);
      if (category) return canonicalLocalizedLocationPath(target, {
        countrySlug,
        categorySlug: targetCategorySlug(category, target),
        parentCategorySlug: targetParentCategorySlug(category, target),
      });
    }

    const cityLists = new Map<string, City[]>();
    await Promise.all(SUPPORTED_LANGS.map(async (language) => cityLists.set(language, await fetchCities(countryIdentity.code || countryIdentity.slug, language))));
    const cityIdentity = findLocalizedIdentity(cityLists, route[1], (item) => [item.slug, item.localized_slug, item.name, item.localized_name]);
    const city = cityIdentity && localizedEntity(cityLists, cityIdentity.id, target);
    if (city) {
      const citySlug = city.localized_slug || city.slug;
      if (route.length === 2) return canonicalLocalizedLocationPath(target, { countrySlug, citySlug });
      if (isCategorySegment(route[2]) && route.length >= 4) {
        const lists = await loadLocalizedLists(countryIdentity);
        const categoryIdentity = findLocalizedIdentity(lists.categories, route[route.length - 1], (item) => [categoryMatches(route[route.length - 1], item) ? route[route.length - 1] : '']);
        const category = categoryIdentity && localizedEntity(lists.categories, categoryIdentity.id, target);
        if (category) return canonicalLocalizedLocationPath(target, {
          countrySlug,
          citySlug,
          categorySlug: targetCategorySlug(category, target),
          parentCategorySlug: targetParentCategorySlug(category, target),
        });
      }
      if (route.length === 3) {
        const businessPath = await businessTargetPath(route[2], target, countryIdentity.id, cityIdentity.id);
        if (businessPath) return businessPath;
      }
    }
  }

  // Legacy and location-free business routes still resolve via the public API.
  if (route.length === 2 && isBusinessSegment(route[0])) {
    const businessPath = await businessTargetPath(route[1], target);
    if (businessPath) return businessPath;
  }

  return switchLocalizedPath(pathname, target);
}
