import { normalizeLang, type SupportedLang } from './lang';

export type SemanticRouteId =
  | 'home' | 'search' | 'countries' | 'country' | 'cities' | 'city'
  | 'categories' | 'category' | 'country_category' | 'business'
  | 'locations' | 'town' | 'data_sources'
  | 'list_business_free' | 'list_business_confirmation' | 'claim_business'
  | 'about' | 'how_it_works' | 'blog' | 'blog_article' | 'login' | 'dashboard'
  | 'privacy' | 'terms' | 'cookies';

const segments: Record<SupportedLang, Record<string, string>> = {
  en: { search: 'search', countries: 'countries', country: 'countries', cities: 'cities', city: 'cities', locations: 'locations', town: 'places', categories: 'categories', category: 'categories', country_category: 'categories', data_sources: 'data-sources', business: 'business', list_business_free: 'list-your-business-free', list_business_confirmation: 'confirmation', claim_business: 'claim', about: 'about', how_it_works: 'how-it-works', blog: 'blog', login: 'login', dashboard: 'dashboard', privacy: 'privacy', terms: 'terms', cookies: 'cookies' },
  pt: { search: 'pesquisar', countries: 'paises', country: 'paises', cities: 'cidades', city: 'cidades', locations: 'localizacoes', town: 'places', categories: 'categorias', category: 'categorias', country_category: 'categorias', data_sources: 'fontes-de-dados', business: 'empresa', list_business_free: 'publicar-a-sua-empresa-gratis', list_business_confirmation: 'confirmacao', claim_business: 'reivindicar-empresa', about: 'sobre', how_it_works: 'como-funciona', blog: 'blog', login: 'entrar', dashboard: 'painel', privacy: 'privacidade', terms: 'termos', cookies: 'cookies' },
  nl: { search: 'zoeken', countries: 'landen', country: 'landen', cities: 'steden', city: 'steden', locations: 'locaties', town: 'places', categories: 'categorieen', category: 'categorieen', country_category: 'categorieen', data_sources: 'databronnen', business: 'bedrijf', list_business_free: 'bedrijf-gratis-aanmelden', list_business_confirmation: 'bevestiging', claim_business: 'bedrijf-claimen', about: 'over-ons', how_it_works: 'hoe-het-werkt', blog: 'blog', login: 'inloggen', dashboard: 'dashboard', privacy: 'privacy', terms: 'voorwaarden', cookies: 'cookies' },
  fr: { search: 'recherche', countries: 'pays', country: 'pays', cities: 'villes', city: 'villes', locations: 'lieux', town: 'places', categories: 'categories', category: 'categories', country_category: 'categories', data_sources: 'sources-de-donnees', business: 'entreprise', list_business_free: 'ajouter-votre-entreprise-gratuitement', list_business_confirmation: 'confirmation', claim_business: 'revendiquer-entreprise', about: 'a-propos', how_it_works: 'comment-ca-marche', blog: 'blog', login: 'connexion', dashboard: 'tableau-de-bord', privacy: 'confidentialite', terms: 'conditions', cookies: 'cookies' },
  de: { search: 'suche', countries: 'laender', country: 'laender', cities: 'staedte', city: 'staedte', locations: 'orte', town: 'places', categories: 'kategorien', category: 'kategorien', country_category: 'kategorien', data_sources: 'datenquellen', business: 'unternehmen', list_business_free: 'unternehmen-kostenlos-eintragen', list_business_confirmation: 'bestaetigung', claim_business: 'unternehmen-beanspruchen', about: 'ueber-uns', how_it_works: 'so-funktioniert-es', blog: 'blog', login: 'anmelden', dashboard: 'dashboard', privacy: 'datenschutz', terms: 'bedingungen', cookies: 'cookies' },
  es: { search: 'buscar', countries: 'paises', country: 'paises', cities: 'ciudades', city: 'ciudades', locations: 'localidades', town: 'places', categories: 'categorias', category: 'categorias', country_category: 'categorias', data_sources: 'fuentes-de-datos', business: 'empresa', list_business_free: 'publicar-su-empresa-gratis', list_business_confirmation: 'confirmacion', claim_business: 'reclamar-empresa', about: 'sobre-nosotros', how_it_works: 'como-funciona', blog: 'blog', login: 'iniciar-sesion', dashboard: 'panel', privacy: 'privacidad', terms: 'terminos', cookies: 'cookies' },
};

const internalSegments: Record<string, string> = {
  search: 'search', countries: 'countries', cities: 'cities', locations: 'locations', town: 'places', categories: 'categories', business: 'business',
  list_business_free: 'list-your-business-free',
  'list-your-business-free': 'list-your-business-free', confirmation: 'confirmation', claim: 'claim', about: 'about',
  'how-it-works': 'how-it-works', blog: 'blog', login: 'login', dashboard: 'dashboard', privacy: 'privacy', terms: 'terms', cookies: 'cookies', data_sources: 'data-sources',
};

export function localizedSegment(lang: string, route: SemanticRouteId): string {
  return segments[normalizeLang(lang)][route] || route;
}

export function localizedPath(lang: string, route: SemanticRouteId, values: Record<string, string> = {}): string {
  const code = normalizeLang(lang);
  const map = segments[code];
  switch (route) {
    case 'home': return `/${code}`;
    case 'country': return `/${code}/${values.countrySlug || ''}`;
    case 'city': return `/${code}/${values.countrySlug || ''}/${values.citySlug || ''}`;
    case 'category': return `/${code}/${map.categories}/${values.categorySlug || ''}`;
    case 'country_category': return `/${code}/${values.countrySlug || ''}/${map.country_category}/${values.categorySlug || ''}`;
    case 'business': return `/${code}/${map.business}/${values.businessSlug || ''}`;
    case 'town': return `/${code}/${map.town}/${values.townSlug || ''}`;
    case 'blog_article': return `/${code}/${map.blog}/${values.articleSlug || ''}`;
    case 'list_business_confirmation': return `/${code}/${map.list_business_free}/${map.list_business_confirmation}`;
    default: return `/${code}/${map[route] || route}`;
  }
}

export function localizedCountryPath(lang: string, countrySlug: string): string {
  return localizedPath(lang, 'country', { countrySlug });
}

export function localizedCityPath(lang: string, countrySlug: string, citySlug: string): string {
  return localizedPath(lang, 'city', { countrySlug, citySlug });
}

export function localizedTownPath(lang: string, townSlug: string): string {
  return localizedPath(lang, 'town', { townSlug });
}

export function localizedDataSourcesPath(lang: string): string {
  return localizedPath(lang, "data_sources");
}

/** Auth routes intentionally use the stable internal English slug after the locale. */
export function localizedAuthPath(lang: string, route: 'forgot-password' | 'reset-password' | 'login' | 'signup' | 'verify' | 'check-email'): string {
  return `/${normalizeLang(lang)}/${route}`;
}

export const RESERVED_APPLICATION_SLUGS = new Set([
  'forgot-password',
  'reset-password',
  'login',
  'signup',
  'dashboard',
  'verify',
  'verify-account',
  'check-email',
]);

export function reservedApplicationPath(lang: string, slug: string): string | null {
  const normalizedSlug = slug.trim().toLowerCase();
  if (!RESERVED_APPLICATION_SLUGS.has(normalizedSlug)) return null;
  return `/${normalizeLang(lang)}/${normalizedSlug}`;
}

export function localizedCategoryPath(lang: string, categorySlug: string): string {
  return localizedPath(lang, "category", { categorySlug });
}

export function localizedCountryCategoryPath(lang: string, countrySlug: string, categorySlug: string, childCategorySlug?: string): string {
  const code = normalizeLang(lang);
  const categorySegment = segments[code].categories;
  return childCategorySlug
    ? `/${code}/${countrySlug}/${categorySegment}/${categorySlug}/${childCategorySlug}`
    : localizedPath(lang, 'country_category', { countrySlug, categorySlug });
}

export function localizedCityCategoryPath(lang: string, countrySlug: string, citySlug: string, categorySlug: string, childCategorySlug?: string): string {
  const code = normalizeLang(lang);
  const categorySegment = segments[code].categories;
  return childCategorySlug
    ? `/${code}/${countrySlug}/${citySlug}/${categorySegment}/${categorySlug}/${childCategorySlug}`
    : `/${code}/${countrySlug}/${citySlug}/${categorySegment}/${categorySlug}`;
}

export type CanonicalLocationPath = {
  countrySlug: string;
  citySlug?: string;
  categorySlug?: string;
  parentCategorySlug?: string;
};

/** Build canonical location/category URLs from localized entity identities. */
export function canonicalLocalizedLocationPath(lang: string, location: CanonicalLocationPath): string {
  if (location.categorySlug) {
    if (location.citySlug) {
      return localizedCityCategoryPath(
        lang,
        location.countrySlug,
        location.citySlug,
        location.parentCategorySlug || location.categorySlug,
        location.parentCategorySlug ? location.categorySlug : undefined,
      );
    }
    return localizedCountryCategoryPath(
      lang,
      location.countrySlug,
      location.parentCategorySlug || location.categorySlug,
      location.parentCategorySlug ? location.categorySlug : undefined,
    );
  }
  return location.citySlug
    ? localizedCityPath(lang, location.countrySlug, location.citySlug)
    : localizedCountryPath(lang, location.countrySlug);
}

export function comparableRouteValue(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function matchesLocalizedRouteValue(value: string, candidates: Array<string | undefined | null>): boolean {
  const target = comparableRouteValue(value);
  return candidates.some((candidate) => candidate && comparableRouteValue(candidate) === target);
}

export function internalPath(pathname: string): string | null {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const lang = normalizeLang(parts[0]);
  const map = segments[lang];
  const [first, ...rest] = parts.slice(1);
  // Localized business URLs are canonical public routes. Keep them on the
  // catch-all page so the listing is resolved in the requested language.
  if (first === map.business && rest.length > 0) return null;
  // These localized index paths are already canonical App Router routes.
  // Do not rewrite them to a slash-terminated equivalent: production Next
  // normalizes that destination back to the same URL and loops forever.
  if (!rest.length && ['search', 'countries', 'cities', 'locations', 'categories', 'data-sources'].includes(first)) return null;
  if (first === map.country) {
    if (rest.length >= 3 && rest[1] === map.country_category) return `/${lang}/countries/${rest[0]}/categories/${rest.slice(2).join('/')}`;
    return rest.length ? `/${lang}/countries/${rest.join('/')}` : `/${lang}/countries`;
  }
  if (first === map.cities) return rest.length ? `/${lang}/cities/${rest.join('/')}` : `/${lang}/cities`;
  if (first === map.categories) return rest.length ? `/${lang}/categories/${rest.join('/')}` : `/${lang}/categories`;
  if (first === map.list_business_free && rest[0] === map.list_business_confirmation) return `/${lang}/list-your-business/confirmation`;
  const internal = Object.entries(map).find(([key, value]) => key !== 'country' && key !== 'city' && key !== 'category' && key !== 'country_category' && value === first)?.[0];
  if (!internal) return null;
  const internalFirst = internalSegments[internal] || first;
  return `/${lang}/${internalFirst}${rest.length ? `/${rest.join('/')}` : ''}`;
}

export function localizedStaticSegment(lang: string, segment: string): string {
  const code = normalizeLang(lang);
  const map = segments[code];
  return Object.entries(map).find(([key]) => key === segment)?.[1] || segment;
}

export function localizedLegacyPath(lang: string, pathname: string): string | null {
  const code = normalizeLang(lang);
  const parts = pathname.split('/').filter(Boolean).slice(1);
  const [first, ...rest] = parts;
  if (!first) return localizedPath(code, 'home');
  if (first === 'countries') {
    if (rest.length >= 3 && rest[1] === 'categories') return localizedPath(code, 'country_category', { countrySlug: rest[0], categorySlug: rest.slice(2).join('/') });
    return rest.length ? localizedPath(code, 'country', { countrySlug: rest.join('/') }) : localizedPath(code, 'countries');
  }
  if (first === 'cities') return rest.length ? `/${code}/${rest.join('/')}` : localizedPath(code, 'cities');
  if (first === 'locations') return localizedPath(code, 'locations');
  if (first === 'places' || first === 'towns') {
    return rest.length ? localizedTownPath(code, rest.join('/')) : localizedPath(code, 'locations');
  }
  if (first === 'categories') return rest.length ? localizedPath(code, 'category', { categorySlug: rest.join('/') }) : localizedPath(code, 'categories');
  if (first === 'business' || first === 'businesses') return localizedPath(code, 'business', { businessSlug: rest.join('/') });
  if ((first === 'list-your-business' || first === 'list-your-business-free') && rest[0] === 'confirmation') return localizedPath(code, 'list_business_confirmation');
  if (first === 'list-your-business' || first === 'list-your-business-free') return localizedPath(code, 'list_business_free');
  if (first === 'claim') return localizedPath(code, 'claim_business');
  const route = Object.entries(internalSegments).find(([, value]) => value === first)?.[0] as SemanticRouteId | undefined;
  return route ? localizedPath(code, route) : null;
}

export function switchLocalizedPath(pathname: string, targetLang: string): string {
  const parts = pathname.split('/').filter(Boolean);
  const current = normalizeLang(parts[0]);
  const target = normalizeLang(targetLang);
  const map = segments[current];
  const [first, ...rest] = parts.slice(1);
  if (!first) return localizedPath(target, 'home');
  if (first === map.country) {
    if (rest.length >= 3 && rest[1] === map.country_category) return localizedPath(target, 'country_category', { countrySlug: rest[0], categorySlug: rest.slice(2).join('/') });
    return rest.length ? localizedPath(target, 'country', { countrySlug: rest.join('/') }) : localizedPath(target, 'countries');
  }
  if (first === map.cities) return rest.length ? `/${target}/${rest.join('/')}` : localizedPath(target, 'cities');
  if (first === map.town) return rest.length ? localizedPath(target, 'town', { townSlug: rest.join('/') }) : localizedPath(target, 'locations');
  if (first === map.categories) return rest.length ? localizedPath(target, 'category', { categorySlug: rest.join('/') }) : localizedPath(target, 'categories');
  const route = Object.entries(map).find(([key, value]) => key !== 'country' && key !== 'city' && key !== 'category' && key !== 'country_category' && value === first)?.[0] as SemanticRouteId | undefined;
  return route ? localizedPath(target, route, { businessSlug: rest.join('/'), articleSlug: rest.join('/') }) : `/${target}/${parts.slice(1).join('/')}`;
}

export function canonicalLocalizedPath(pathname: string, lang: string): string {
  const current = normalizeLang(lang);
  return localizedLegacyPath(current, pathname) || pathname;
}

export const LOCALIZED_ROUTE_SEGMENTS = segments;
