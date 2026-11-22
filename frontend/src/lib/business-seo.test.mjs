import { businessHreflangLanguages, isBusinessIndexable } from './business-seo.ts';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(
  businessHreflangLanguages({ claimed_listing_published: false }).length === 0,
  'Untranslated directory listings must not advertise translated equivalents',
);
assert(
  businessHreflangLanguages({
    claimed_listing_published: true,
    site_languages: { primary: 'en', enabled: ['en', 'nl', 'fr'], ready: ['en', 'nl'] },
  }).join(',') === 'en,nl',
  'Only ready MicroSite languages should be advertised',
);
assert(
  businessHreflangLanguages({
    claimed_listing_published: true,
    site_languages: { primary: '', enabled: [], legacy_language_unknown: true, ready: [] },
  }).length === 0,
  'An unknown legacy source must not claim an English hreflang',
);
assert(!isBusinessIndexable({ category: { slug: 'uncategorized' } }), 'Uncategorized canonical business pages must be noindex');
assert(isBusinessIndexable({ category: { slug: 'restaurants' } }), 'Categorized business pages remain indexable');
