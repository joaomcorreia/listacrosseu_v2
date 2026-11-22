type BusinessUrlInput = {
  slug: string;
  public_slug?: string;
  name?: string;
  canonical_path?: string;
  country?: { slug: string; localized_slug?: string } | null;
  city?: { id?: number; slug: string; localized_slug?: string } | null;
  town?: { slug: string } | null;
};

import { localizedCityPath, localizedPath } from './localized-routes';

function fallbackPublicSlug(business: BusinessUrlInput): string {
  return (business.name || business.slug)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || business.slug;
}

/** Build the canonical localized structural route for a business listing. */
export function getBusinessCanonicalPath(
  business: BusinessUrlInput,
  lang: string,
): string {
  // The API already provides a localized canonical identity independently of
  // optional public city/country display objects. Never borrow another language.
  if (business.canonical_path?.startsWith(`/${lang}/`) &&
      !/[?#\\]/.test(business.canonical_path) && !business.canonical_path.includes('//')) {
    return business.canonical_path;
  }
  const countrySlug = business.country?.localized_slug || business.country?.slug;
  const citySlug = business.city?.localized_slug || business.city?.slug || (business.city?.id ? `city-${business.city.id}` : "");
  if (countrySlug && citySlug) {
    return `${localizedCityPath(lang, countrySlug, citySlug)}/${business.public_slug || fallbackPublicSlug(business)}`;
  }
  return localizedPath(lang, 'business', { businessSlug: business.slug });
}

export function matchesCanonicalBusinessLocation(
  business: BusinessUrlInput, lang: string, countrySlug: string, citySlug: string,
): boolean {
  const parts = business.canonical_path?.split('/');
  return Boolean(parts && parts.length === 5 && parts[1] === lang &&
    parts[2] === countrySlug && parts[3] === citySlug && parts[4]);
}
