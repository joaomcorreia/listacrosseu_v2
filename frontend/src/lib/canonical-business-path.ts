type CanonicalBusinessPathInput = {
  canonical_path?: string;
};

type BusinessLanguageAvailabilityInput = {
  claimed_listing_published?: boolean;
  site_languages?: {
    primary?: string;
    enabled?: string[];
    ready?: string[];
    legacy_language_unknown?: boolean;
  };
};

/**
 * Legacy published MicroSites can predate source-language selection. Keep
 * their default English page reachable, while requiring explicit readiness
 * for every translated locale.
 */
export function canRenderBusinessLanguage(
  business: BusinessLanguageAvailabilityInput,
  lang: string,
): boolean {
  if (!business.claimed_listing_published) return true;
  if (business.site_languages?.ready?.includes(lang)) return true;
  return business.site_languages?.legacy_language_unknown === true && lang === "en";
}

/** Validate a canonical direct route without relying on public location indexes. */
export function matchesCanonicalBusinessPath(
  business: CanonicalBusinessPathInput,
  lang: string,
  countrySlug: string,
  citySlug: string,
  businessSlug: string,
): boolean {
  return business.canonical_path === `/${lang}/${countrySlug}/${citySlug}/${businessSlug}`;
}

/** Return a redirect destination only when it differs from the current URL. */
export function canonicalBusinessRedirectTarget(currentPath: string, canonicalPath: string): string | null {
  return currentPath === canonicalPath ? null : canonicalPath;
}
