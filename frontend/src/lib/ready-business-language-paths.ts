import type { BusinessDetail } from './api';
import { fetchBusinessDetail } from './api';
import { getBusinessCanonicalPath } from './businessUrls';

/** Resolve stable public destinations for the languages a MicroSite can serve. */
export async function getReadyBusinessLanguagePaths(business: BusinessDetail): Promise<Record<string, string>> {
  if (!business.claimed_listing_published) return {};
  const ready = business.site_languages?.ready || [];
  const entries = await Promise.all(ready.map(async (language) => {
    const knownPath = business.localized_paths?.[language];
    if (knownPath?.startsWith(`/${language}/`)) return [language, knownPath] as const;
    try {
      const localized = language === business.site_languages?.primary
        ? business
        : await fetchBusinessDetail({ slug: business.slug, lang: language });
      return [language, getBusinessCanonicalPath(localized, language)] as const;
    } catch {
      return null;
    }
  }));
  return Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => entry !== null));
}
