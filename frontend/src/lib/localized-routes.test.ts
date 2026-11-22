// @ts-expect-error Node's native TypeScript runner requires the source extension.
import { internalPath, localizedAuthPath, localizedDataSourcesPath, localizedPath, reservedApplicationPath } from './localized-routes.ts';
// @ts-expect-error Node's native TypeScript runner requires the source extension.
import { canRenderBusinessLanguage, canonicalBusinessRedirectTarget, matchesCanonicalBusinessPath } from './canonical-business-path.ts';

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

const canonicalRoutes = [
  ['en', 'search'], ['en', 'countries'], ['en', 'cities'], ['en', 'categories'], ['en', 'locations'], ['en', 'data-sources'],
] as const;

assert(internalPath('/pt/search') === null, '/pt/search must remain a canonical internal Search route');
assert(internalPath('/nl/search') === null, '/nl/search must remain a canonical internal Search route');
for (const lang of ['fr', 'de', 'es']) {
  assert(internalPath(`/${lang}/search`) === null, `/${lang}/search must remain a canonical internal Search route`);
}
assert(internalPath('/pt/pesquisar') === '/pt/search', '/pt/pesquisar should resolve once to /pt/search');
assert(internalPath('/nl/zoeken') === '/nl/search', '/nl/zoeken should resolve once to /nl/search');
assert(internalPath('/nl/bedrijf/test-business') === null, 'Localized Dutch business canonicals must reach the catch-all route');
assert(internalPath('/fr/entreprise/test-business') === null, 'Localized French business canonicals must reach the catch-all route');
assert(canonicalBusinessRedirectTarget('/nl/bedrijf/test-business', '/nl/bedrijf/test-business') === null, 'A canonical localized business URL must never redirect to itself');
assert(canonicalBusinessRedirectTarget('/nl/business/test-business', '/nl/bedrijf/test-business') === '/nl/bedrijf/test-business', 'A legacy business URL should redirect to its localized canonical URL');

const boundOfMusic = {
  canonical_path: '/en/austria/linz/bound-of-music',
  claimed_listing_published: true,
  site_languages: { primary: '', enabled: [], ready: [], legacy_language_unknown: true },
};
assert(matchesCanonicalBusinessPath(boundOfMusic, 'en', 'austria', 'linz', 'bound-of-music'), 'Bound of Music canonical route should match the public API identity');
assert(canRenderBusinessLanguage(boundOfMusic, 'en'), 'Legacy Bound of Music English source page must remain reachable without a selected source language');
assert(!canRenderBusinessLanguage(boundOfMusic, 'nl'), 'An unknown source language must not expose an unready Dutch translation');
assert(canRenderBusinessLanguage({ claimed_listing_published: true, site_languages: { primary: 'en', enabled: ['en', 'nl'], ready: ['en', 'nl'] } }, 'nl'), 'A ready translated MicroSite language must remain available');

for (const [lang, segment] of canonicalRoutes) {
  const pathname = `/${lang}/${segment}`;
  assert(internalPath(pathname) === null, `${pathname} must not be rewritten`);
  assert(internalPath(`${pathname}/`) === null, `${pathname}/ must not be rewritten`);
}

const localizedRoutes = [
  ['pt', 'paises', 'countries'], ['pt', 'cidades', 'cities'], ['pt', 'categorias', 'categories'], ['pt', 'localizacoes', 'locations'], ['pt', 'fontes-de-dados', 'data-sources'],
  ['nl', 'landen', 'countries'], ['nl', 'steden', 'cities'], ['nl', 'categorieen', 'categories'], ['nl', 'locaties', 'locations'], ['nl', 'databronnen', 'data-sources'],
  ['fr', 'pays', 'countries'], ['fr', 'villes', 'cities'], ['fr', 'categories', 'categories'], ['fr', 'lieux', 'locations'], ['fr', 'sources-de-donnees', 'data-sources'],
  ['de', 'laender', 'countries'], ['de', 'staedte', 'cities'], ['de', 'kategorien', 'categories'], ['de', 'orte', 'locations'], ['de', 'datenquellen', 'data-sources'],
  ['es', 'paises', 'countries'], ['es', 'ciudades', 'cities'], ['es', 'categorias', 'categories'], ['es', 'localidades', 'locations'], ['es', 'fuentes-de-datos', 'data-sources'],
] as const;

for (const [lang, segment, internalSegment] of localizedRoutes) {
  const pathname = `/${lang}/${segment}`;
  if (lang === 'fr' && segment === 'categories') {
    assert(internalPath(pathname) === null, `${pathname} is already a canonical route`);
    assert(internalPath(`${pathname}/`) === null, `${pathname}/ is already a canonical route`);
  } else {
    assert(internalPath(pathname) === `/${lang}/${internalSegment}`, `${pathname} should rewrite to its route page`);
    assert(internalPath(`${pathname}/`) === `/${lang}/${internalSegment}`, `${pathname}/ should rewrite without a trailing slash`);
  }
}

assert(localizedPath('pt', 'countries') === '/pt/paises', 'PT countries path should remain localized');
assert(localizedPath('nl', 'cities') === '/nl/steden', 'NL cities path should remain localized');
assert(localizedPath('fr', 'categories') === '/fr/categories', 'FR categories path should remain localized');
assert(localizedDataSourcesPath('de') === '/de/datenquellen', 'Data sources should use the shared localized route map');
for (const sourcePath of ['/en/login', '/en/cities/antwerp', '/en/cities/antwerp/restaurants']) {
  const destination = localizedAuthPath('en', 'forgot-password');
  assert(destination === '/en/forgot-password' && destination.startsWith('/'), `${sourcePath} must link to an absolute forgot-password route`);
}
assert(reservedApplicationPath('en', 'forgot-password') === '/en/forgot-password', 'Forgot-password must not resolve as a city');
assert(reservedApplicationPath('en', 'reset-password') === '/en/reset-password', 'Reset-password must not resolve as a city');
assert(reservedApplicationPath('en', 'Antwerp') === null, 'Normal city slugs must remain routable');

assert(internalPath('/pt/paises/portugal') === '/pt/countries/portugal', 'Localized country data routes should still rewrite internally');
assert(internalPath('/pt/categorias/restaurantes') === '/pt/categories/restaurantes', 'Localized category data routes should still rewrite internally');

const localizedLoginRoutes = [
  ['/nl/inloggen', '/nl/login'],
  ['/pt/entrar', '/pt/login'],
  ['/fr/connexion', '/fr/login'],
  ['/es/iniciar-sesion', '/es/login'],
  ['/de/anmelden', '/de/login'],
] as const;

for (const [publicPath, internalRoute] of localizedLoginRoutes) {
  assert(internalPath(publicPath) === internalRoute, `${publicPath} should rewrite to the internal login route`);
}
