type CanonicalBusinessPathInput = {
  canonical_path?: string;
};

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
