const SUPPORTED_LANGUAGES = ['en', 'fr', 'de', 'es', 'pt', 'nl'] as const;

type BusinessSeoInput = {
  claimed_listing_published?: boolean;
  site_languages?: { ready?: string[]; legacy_language_unknown?: boolean };
  category?: { slug?: string } | null;
};

/** Hreflang is emitted only for published MicroSite locales marked ready. */
export function businessHreflangLanguages(business: BusinessSeoInput): string[] {
  if (!business.claimed_listing_published || business.site_languages?.legacy_language_unknown) return [];
  const ready = new Set(business.site_languages?.ready || []);
  return SUPPORTED_LANGUAGES.filter((language) => ready.has(language));
}

/** Keep indexability attached to the canonical business page, not its redirect alias. */
export function isBusinessIndexable(business: BusinessSeoInput): boolean {
  return business.category?.slug !== 'uncategorized';
}
