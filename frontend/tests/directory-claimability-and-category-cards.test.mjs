import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const searchClient = readFileSync('src/components/SearchPageClient.tsx', 'utf8');
const searchApi = readFileSync('src/app/api/listings/search/route.ts', 'utf8');
const claimSearchPage = readFileSync('src/app/[lang]/search-for-your-business/page.tsx', 'utf8');
const backendSearch = readFileSync('../backend/listings/api/views.py', 'utf8');
const categoryCard = readFileSync('src/components/CategoryCard.tsx', 'utf8');
const categoryManager = readFileSync('src/components/PopularCategoriesManager.tsx', 'utf8');
const countryPage = readFileSync('src/components/CountryPageClient.tsx', 'utf8');
const debugHelper = readFileSync('src/lib/debug.ts', 'utf8');
const homePage = readFileSync('src/app/[lang]/page.tsx', 'utf8');
const cityPage = readFileSync('src/app/[lang]/cities/[slug]/CityPageClient.tsx', 'utf8');
const sharedDirectoryGrid = readFileSync('src/components/DirectoryBusinessSections.tsx', 'utf8');

test('claim search is localized, indexable when unfiltered, paginated and reuses the existing claim route', () => {
  assert.match(claimSearchPage, /noindex: hasSearchQueryParams\(query\)/);
  assert.match(searchClient, /en: \{ title: "Search for Your Business"/);
  for (const language of ['pt', 'nl', 'fr', 'de', 'es']) assert.match(searchClient, new RegExp(`${language}: \\{ title:`));
  assert.match(searchClient, /claimable_only:\s*claimableOnly/);
  assert.match(searchClient, /!claimableOnly && response\.country_context/);
  assert.match(searchClient, /!claimableOnly && response\.canonical_location/);
  assert.match(searchClient, /\/claim\?business=\$\{business\.id\}/);
  assert.match(searchClient, /localizedPath\(lang, "list_business_free"\)/);
  assert.match(searchClient, /limit,\s*offset: newOffset/);
  assert.match(searchApi, /claimable_only/);
  assert.match(backendSearch, /qs = qs\.filter\(tier="free"\).*_has_active_claim=False/s);
});

test('category appearance editor exposes safe inherited and per-category controls', () => {
  assert.match(categoryCard, /category\.card_appearance/);
  assert.match(categoryCard, /appearance\.mode === "image"/);
  assert.match(categoryManager, /Directory category card defaults/);
  assert.match(categoryManager, /custom override/);
  assert.match(categoryManager, /Use inherited defaults/);
});

test('country results use one page size and keep claimed spotlight results out of the empty state', () => {
  assert.match(countryPage, /fetchBusinessesByLocation\(countrySlug, undefined, \{ limit, offset: currentPage \* limit/);
  assert.match(countryPage, /directoryBusinesses\.length > 0 \|\| spotlightBusinesses\.length > 0/);
  assert.match(countryPage, /fetchCategoriesByLocation\(countrySlug, undefined, lang\)/);
  assert.match(countryPage, /category\.business_count/);
  assert.doesNotMatch(countryPage, /const results = businesses\?\.results \|\| \[\]/);
});

test('runtime debug output remains disabled in production builds', () => {
  assert.match(debugHelper, /process\.env\.NODE_ENV !== "production"/);
  assert.match(debugHelper, /NEXT_PUBLIC_DEBUG_LOGS === "1"/);
});

test('empty ad placeholders do not reserve directory or homepage space and business grids share breakpoints', () => {
  assert.doesNotMatch(homePage, /<AdPlaceholder/);
  assert.doesNotMatch(countryPage, /<AdPlaceholder/);
  assert.doesNotMatch(cityPage, /<AdPlaceholder/);
  assert.match(sharedDirectoryGrid, /grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3/);
});
