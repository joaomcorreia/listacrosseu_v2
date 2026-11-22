"use client";
import { useNavigationRouter as useRouter } from "@/hooks/useNavigationRouter";

import { useEffect, useState } from "react";
import Link from "@/components/NavigationLink";
import { useSearchParams, usePathname } from "next/navigation";
import { normalizeLang } from "@/lib/lang";
import { useTranslations } from "@/i18n/translations";
import {
  fetchBusinesses,
  fetchCountries,
  fetchCountriesWithStats,
  fetchCategories,
  fetchCategoriesByLocation,
  fetchBusinessesByLocation,
  fetchCountryDiscovery,
  fetchCities,
  type Business,
  type Country,
  type City,
  type Category,
  type CountryWithStats,
  type BusinessSearchResult,
  type CountryDiscoveryResult,
} from "@/lib/api/listings";
import {
  fetchUiText,
  type UiTextResponse,
} from "@/lib/api";
import SnowBackground from "@/components/SnowBackground";
import BusinessCard from "@/components/BusinessCard";
import DirectoryBusinessList from "@/components/DirectoryBusinessList";
import DirectoryViewToggle, { type DirectoryView } from "@/components/DirectoryViewToggle";
import DirectoryBusinessSections from "@/components/DirectoryBusinessSections";
import { detectVisitorCountry } from "@/lib/visitor-country";
import { sanitizeSearchValue } from "@/lib/searchValues";
import { getBusinessCanonicalPath } from "@/lib/businessUrls";
import { getRecommendationCategoryCandidates } from "@/lib/related-categories";
import { localizedCityPath, localizedCountryCategoryPath, localizedPath } from "@/lib/localized-routes";
import BusinessAutocompleteInput from "@/components/BusinessAutocompleteInput";

type Option = { label: string; value: string };

const locationLabels: Record<string, string> = {
  en: "City or country",
  fr: "Ville ou pays",
  de: "Stadt oder Land",
  es: "Ciudad o país",
  pt: "Cidade ou país",
  nl: "Stad of land",
};

const defaultUiText: UiTextResponse = {
  group: 0,
  language: "en",
  data: {},
  updated_at: "",
};

type RecommendationGroup = { key: 'city' | 'country' | 'europe'; title: string; businesses: Business[] };

const recommendationCopy: Record<string, { business: string; verified: string; view: string; similarCity: (city: string) => string; moreCountry: (category: string, country: string) => string; europe: string; heading: string }> = {
  en: { business: "Business", verified: "Verified", view: "View listing →", similarCity: (city) => `Similar businesses in ${city}`, moreCountry: (category, country) => `More ${category} businesses in ${country}`, europe: "Explore similar businesses across Europe", heading: "Similar businesses" },
  pt: { business: "Empresa", verified: "Verificada", view: "Ver ficha →", similarCity: (city) => `Empresas semelhantes em ${city}`, moreCountry: (category, country) => `Mais empresas de ${category} em ${country}`, europe: "Explore empresas semelhantes em toda a Europa", heading: "Empresas semelhantes" },
  nl: { business: "Bedrijf", verified: "Geverifieerd", view: "Vermelding bekijken →", similarCity: (city) => `Vergelijkbare bedrijven in ${city}`, moreCountry: (category, country) => `Meer ${category}-bedrijven in ${country}`, europe: "Ontdek vergelijkbare bedrijven in Europa", heading: "Vergelijkbare bedrijven" },
  fr: { business: "Entreprise", verified: "Vérifiée", view: "Voir la fiche →", similarCity: (city) => `Entreprises similaires à ${city}`, moreCountry: (category, country) => `Autres entreprises ${category} en ${country}`, europe: "Découvrez des entreprises similaires en Europe", heading: "Entreprises similaires" },
  de: { business: "Unternehmen", verified: "Verifiziert", view: "Eintrag ansehen →", similarCity: (city) => `Ähnliche Unternehmen in ${city}`, moreCountry: (category, country) => `Weitere ${category}-Unternehmen in ${country}`, europe: "Ähnliche Unternehmen in Europa entdecken", heading: "Ähnliche Unternehmen" },
  es: { business: "Empresa", verified: "Verificada", view: "Ver ficha →", similarCity: (city) => `Empresas similares en ${city}`, moreCountry: (category, country) => `Más empresas de ${category} en ${country}`, europe: "Explore empresas similares en Europa", heading: "Empresas similares" },
};

const recommendationLoadingCopy: Record<string, string> = {
  en: "Finding similar businesses...",
  pt: "A procurar empresas semelhantes...",
  nl: "Vergelijkbare bedrijven zoeken...",
  fr: "Recherche d'entreprises similaires...",
  de: "Ähnliche Unternehmen werden gesucht...",
  es: "Buscando empresas similares...",
};

function SearchRecommendationCard({ business, lang }: { business: Business; lang: string }) {
  const copy = recommendationCopy[lang] || recommendationCopy.en;
  const category = business.category?.localized_name || business.category?.name || copy.business;
  const location = [business.city?.localized_name || business.city?.name, business.country?.localized_name || business.country?.name].filter(Boolean).join(', ');
  return <Link href={getBusinessCanonicalPath(business, lang)} className="group flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="line-clamp-2 text-lg font-bold text-slate-900 group-hover:text-blue-700">{business.name}</h3><p className="mt-1 text-sm font-semibold text-slate-600">{category}</p></div>{business.tier === 'claimed' && <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-1 text-xs font-bold text-emerald-800">{copy.verified}</span>}</div><p className="mt-2 text-sm text-slate-500">{location}</p>{business.description && <p className="mt-3 line-clamp-2 text-sm leading-6 text-slate-600">{business.description}</p>}<span className="mt-auto pt-4 text-sm font-bold text-blue-700">{copy.view}</span></Link>;
}

const countryDiscoveryCopy: Record<string, { cities: string; categories: string; claimed: string; ordinary: string; explore: string; viewAll: string; businesses: string }> = {
  en: { cities: "Cities in {country}", categories: "Popular categories in {country}", claimed: "Top matches for your search", ordinary: "More businesses", explore: "Explore another country", viewAll: "View all", businesses: "businesses" },
  pt: { cities: "Cidades em {country}", categories: "Categorias populares em {country}", claimed: "Empresas com ficha reivindicada", ordinary: "Explore empresas", explore: "Explorar outro país", viewAll: "Ver todas", businesses: "empresas" },
  nl: { cities: "Steden in {country}", categories: "Populaire categorieën in {country}", claimed: "Geclaimde bedrijven", ordinary: "Bedrijven ontdekken", explore: "Een ander land verkennen", viewAll: "Alles bekijken", businesses: "bedrijven" },
  fr: { cities: "Villes en {country}", categories: "Catégories populaires en {country}", claimed: "Entreprises revendiquées", ordinary: "Découvrir des entreprises", explore: "Explorer un autre pays", viewAll: "Tout voir", businesses: "entreprises" },
  de: { cities: "Städte in {country}", categories: "Beliebte Kategorien in {country}", claimed: "Beanspruchte Unternehmen", ordinary: "Unternehmen entdecken", explore: "Ein anderes Land entdecken", viewAll: "Alle anzeigen", businesses: "Unternehmen" },
  es: { cities: "Ciudades en {country}", categories: "Categorías populares en {country}", claimed: "Empresas reclamadas", ordinary: "Descubrir empresas", explore: "Explorar otro país", viewAll: "Ver todas", businesses: "empresas" },
};

const countryDiscoverySectionLabels: Record<string, { claimed: string; ordinary: string }> = {
  en: { claimed: "Top matches for your search", ordinary: "More businesses" },
  pt: { claimed: "Mais relevantes para a sua pesquisa", ordinary: "Mais empresas" },
  nl: { claimed: "Beste resultaten voor uw zoekopdracht", ordinary: "Meer bedrijven" },
  fr: { claimed: "Meilleurs résultats pour votre recherche", ordinary: "Plus d’entreprises" },
  de: { claimed: "Beste Treffer für Ihre Suche", ordinary: "Weitere Unternehmen" },
  es: { claimed: "Mejores resultados para tu búsqueda", ordinary: "Más empresas" },
};

function CountryDiscoveryHub({ data, lang, view }: { data: CountryDiscoveryResult; lang: string; view: DirectoryView }) {
  const copy = { ...(countryDiscoveryCopy[lang] || countryDiscoveryCopy.en), ...(countryDiscoverySectionLabels[lang] || countryDiscoverySectionLabels.en) };
  const countryName = data.country.localized_name || data.country.name;
  const title = (template: string) => template.replace("{country}", countryName);
  const businessGrid = (businesses: Business[]) => view === "list"
    ? <DirectoryBusinessList businesses={businesses} lang={lang} />
    : <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">{businesses.map((business) => <BusinessCard key={business.id} business={business as any} lang={lang} />)}</div>;
  return <div className="space-y-10">
    <header>
      <h2 className="text-3xl font-bold text-slate-900">{countryName}</h2>
    </header>
    <section><h2 className="mb-4 text-2xl font-bold text-slate-900">{title(copy.cities)}</h2><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{data.cities.slice(0, 24).map((city) => <Link key={city.id} href={localizedCityPath(lang, data.country.localized_slug || data.country.slug, city.localized_slug || city.slug)} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-blue-300"><h3 className="font-semibold text-slate-900">{city.localized_name || city.name}</h3><p className="mt-2 text-sm text-slate-500">{city.business_count.toLocaleString()} {copy.businesses}</p></Link>)}</div></section>
    <section><h2 className="mb-4 text-2xl font-bold text-slate-900">{title(copy.categories)}</h2><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{data.categories.slice(0, 24).map((category) => <Link key={category.id} href={localizedCountryCategoryPath(lang, data.country.localized_slug || data.country.slug, category.parent_localized_slug || category.localized_slug || category.slug, category.parent_id ? (category.localized_slug || category.slug) : undefined)} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-blue-300"><h3 className="font-semibold text-slate-900">{category.localized_name || category.name}</h3><p className="mt-2 text-sm text-slate-500">{(category.business_count || 0).toLocaleString()} {copy.businesses}</p></Link>)}</div></section>
    {data.claimed_businesses.length > 0 && <section><h2 className="mb-4 text-2xl font-bold text-slate-900">{copy.claimed}</h2>{businessGrid(data.claimed_businesses)}</section>}
    {data.ordinary_businesses.length > 0 && <section><h2 className="mb-4 text-2xl font-bold text-slate-900">{copy.ordinary}</h2>{businessGrid(data.ordinary_businesses)}</section>}
    <div className="text-center"><Link href={localizedPath(lang, "countries")} className="font-semibold text-blue-700 hover:text-blue-900">{copy.explore} →</Link></div>
  </div>;
}

export default function SearchPageClient({ initialLang }: { initialLang: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParamsUrl = useSearchParams();
  const lang = normalizeLang(initialLang);
  const t = useTranslations(lang);

  const [q, setQ] = useState("");
  const [location, setLocation] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("");
  const [isMicro, setIsMicro] = useState(false);

  const [countries, setCountries] = useState<Option[]>([]);
  const [cities, setCities] = useState<Option[]>([]);
  const [categories, setCategories] = useState<Option[]>([]);
  const [uiText, setUiText] = useState<UiTextResponse>(defaultUiText);

  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [total, setTotal] = useState(0);
  const [limit] = useState(20);
  const [offset, setOffset] = useState(0);
  const [view, setView] = useState<DirectoryView>("grid");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fallbackMessage, setFallbackMessage] = useState<string | null>(null);
  const [detectedCountry, setDetectedCountry] = useState<CountryWithStats | null>(null);
  const [discoveryCountries, setDiscoveryCountries] = useState<CountryWithStats[]>([]);
  const [discoveryCategories, setDiscoveryCategories] = useState<Category[]>([]);
  const [discoveryBusinesses, setDiscoveryBusinesses] = useState<Business[]>([]);
  const [discoveryLoading, setDiscoveryLoading] = useState(true);
  const [recommendationGroups, setRecommendationGroups] = useState<RecommendationGroup[]>([]);
  const [recommendationLoading, setRecommendationLoading] = useState(false);
  const [countryDiscovery, setCountryDiscovery] = useState<CountryDiscoveryResult | null>(null);

  const hasActiveSearch = Boolean(q || location || country || city || category || isMicro);

  useEffect(() => {
    const saved = window.localStorage.getItem("listacrosseu-directory-view");
    if (saved === "grid" || saved === "list") setView(saved);
  }, []);

  function changeView(nextView: DirectoryView) {
    setView(nextView);
    window.localStorage.setItem("listacrosseu-directory-view", nextView);
  }



  // Load filters and UI text on mount and when language changes
  useEffect(() => {
    let cancelled = false;
    // Do not display the previous locale's server-provided copy while the new
    // locale is loading. The local dictionary remains available immediately.
    setUiText({ ...defaultUiText, language: lang });

    async function loadFiltersAndText() {
      try {
        const [countryData, categoryData, cityData, textData] = await Promise.all([
          fetchCountries(lang),
          fetchCategories(lang),
          fetchCities(undefined, lang),
          fetchUiText("search", lang).catch(() => defaultUiText), // fallback if no translations
        ]);
        if (cancelled) return;

        setCountries(
          (Array.isArray(countryData) ? countryData : []).map((c) => ({
            label: c.localized_name || c.name,
            value: c.slug,
          }))
        );
        setCategories(
          (Array.isArray(categoryData) ? categoryData : []).map((c) => ({
            label: c.localized_name || c.name,
            value: c.slug,
          }))
        );
        setCities(
          (Array.isArray(cityData) ? cityData : []).filter((c) => c && c.country).map((c) => ({
            label: `${c.localized_name || c.name}, ${c.country.localized_name || c.country.name}`,
            value: c.slug,
          }))
        );
        setUiText(textData?.language === lang && textData?.data ? textData : { ...defaultUiText, language: lang });
      } catch (err) {
        console.error(err);
        if (!cancelled) setError(t.forms.search.messages.filterLoadFailed);
      }
    }

    loadFiltersAndText();
    return () => {
      cancelled = true;
    };
  }, [lang]);

  useEffect(() => {
    if (hasActiveSearch) return;
    let cancelled = false;
    setDiscoveryLoading(true);

    async function loadDiscovery() {
      try {
        const [visitorCode, countryData, globalCategories] = await Promise.all([
          detectVisitorCountry(),
          fetchCountriesWithStats(lang),
          fetchCategories(lang),
        ]);
        if (cancelled) return;

        const preferred = visitorCode
          ? countryData.find((item) => item.code?.toUpperCase() === visitorCode || item.slug.toUpperCase() === visitorCode)
          : undefined;
        const otherCountries = countryData
          .filter((item) => item.slug !== preferred?.slug)
          .slice(0, 12);

        if (preferred) {
          const [countryCategories, countryBusinesses] = await Promise.all([
            fetchCategoriesByLocation(preferred.slug),
            fetchBusinessesByLocation(preferred.slug, undefined, { limit: 6 }),
          ]);
          if (cancelled) return;
          setDetectedCountry(preferred);
          setDiscoveryCategories(countryCategories.slice(0, 10));
          setDiscoveryBusinesses(countryBusinesses.results);
        } else {
          setDetectedCountry(null);
          setDiscoveryCategories(globalCategories.slice(0, 10));
          // An empty search is an orientation state, not a request for the
          // entire directory. Avoid a broad global business query here.
          setDiscoveryBusinesses([]);
        }
        setDiscoveryCountries(otherCountries);
      } catch (discoveryError) {
        console.error(discoveryError);
        if (!cancelled) {
          setDetectedCountry(null);
          setDiscoveryCategories([]);
          setDiscoveryBusinesses([]);
          setDiscoveryCountries([]);
        }
      } finally {
        if (!cancelled) setDiscoveryLoading(false);
      }
    }

    loadDiscovery();
    return () => {
      cancelled = true;
    };
  }, [lang, hasActiveSearch]);

  useEffect(() => {
    if (!hasActiveSearch || businesses.length === 0) {
      setRecommendationGroups([]);
      return;
    }
    const source = businesses[0];
    const categoryCandidates = getRecommendationCategoryCandidates(source.category);
    const countrySlug = source.country?.slug || source.country_slug;
    const citySlug = source.city?.slug || source.city_slug;
    if (!categoryCandidates.length || !countrySlug || !citySlug) {
      setRecommendationGroups([]);
      return;
    }
    let cancelled = false;
    setRecommendationLoading(true);
    const primaryIds = businesses.map((business) => business.id);

    async function loadLevel(filters: { country?: string; city?: string }, exclusions: number[]) {
      const responses = await Promise.all(categoryCandidates.map((category) => fetchBusinesses({ ...filters, category, limit: 8, exclude_ids: exclusions })));
      const seen = new Set<number>();
      return responses.flatMap((response) => response.results).filter((business) => {
        if (seen.has(business.id)) return false;
        seen.add(business.id);
        return true;
      }).slice(0, 8);
    }

    async function loadRecommendations() {
      try {
        const cityResults = await loadLevel({ country: countrySlug, city: citySlug }, primaryIds);
        const cityIds = cityResults.map((business) => business.id);
        const countryResults = await loadLevel({ country: countrySlug }, [...primaryIds, ...cityIds]);
        const countryIds = countryResults.map((business) => business.id);
        const europeResults = await loadLevel({}, [...primaryIds, ...cityIds, ...countryIds]);
        const seen = new Set(primaryIds);
        const groups: RecommendationGroup[] = [];
        const addGroup = (key: RecommendationGroup['key'], title: string, results: Business[]) => {
          const unique = results.filter((business) => !seen.has(business.id));
          unique.forEach((business) => seen.add(business.id));
          if (unique.length) groups.push({ key, title, businesses: unique });
        };
        const copy = recommendationCopy[lang] || recommendationCopy.en;
        addGroup('city', copy.similarCity(source.city?.localized_name || source.city?.name || citySlug), cityResults);
        addGroup('country', copy.moreCountry(source.category?.localized_name || source.category?.name || copy.business, source.country?.localized_name || source.country?.name || countrySlug), countryResults);
        addGroup('europe', copy.europe, europeResults);
        if (!cancelled) setRecommendationGroups(groups);
      } catch (recommendationError) {
        console.error(recommendationError);
        if (!cancelled) setRecommendationGroups([]);
      } finally {
        if (!cancelled) setRecommendationLoading(false);
      }
    }
    loadRecommendations();
    return () => { cancelled = true; };
  }, [businesses, hasActiveSearch, lang]);

  type SearchState = {
    q: string;
    location: string;
    country: string;
    city: string;
    category: string;
    isMicro: boolean;
  };

  async function runSearch(newOffset = 0, overrides: Partial<SearchState> = {}) {
    const search = { q, location, country, city, category, isMicro, ...overrides };
    try {
      setLoading(true);
      setError(null);
      setCountryDiscovery(null);
      const response = await fetchBusinesses({
        lang,
        q: search.q || undefined,
        location: search.location || undefined,
        country: search.country || undefined,
        city: search.city || undefined,
        category: search.category || undefined,
        is_micro: search.isMicro ? true : undefined,
        limit,
        offset: newOffset,
      });

      if (response.country_context && search.q && !search.location && !search.country && !search.city && !search.category) {
        const discovery = await fetchCountryDiscovery(response.country_context.slug, lang);
        setCountryDiscovery(discovery);
        setBusinesses([]);
        setTotal(0);
        setOffset(0);
        return;
      }
      setCountryDiscovery(null);

      if (response.canonical_location && search.q && !search.location && !search.country && !search.city && !search.category) {
        router.replace(response.canonical_location.path);
        return;
      }

      setBusinesses(response.results);
      setTotal(response.total);
      setOffset(response.offset);
      setFallbackMessage(response.fallback_message || null);
      // Keep draft inputs under the user's control. Backend normalization is
      // useful response metadata, but must not overwrite text being edited.
    } catch (err) {
      console.error(err);
      setError(t.forms.search.messages.failed);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const next = {
      q: sanitizeSearchValue(searchParamsUrl.get("q")),
      location: sanitizeSearchValue(searchParamsUrl.get("location")),
      country: sanitizeSearchValue(searchParamsUrl.get("country")),
      city: sanitizeSearchValue(searchParamsUrl.get("city")),
      category: sanitizeSearchValue(searchParamsUrl.get("category")),
      isMicro: searchParamsUrl.get("is_micro") === "true",
    };
    setQ(next.q);
    setLocation(next.location);
    setCountry(next.country);
    setCity(next.city);
    setCategory(next.category);
    setIsMicro(next.isMicro);
    if (Object.values(next).some(Boolean)) runSearch(0, next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, searchParamsUrl.toString()]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const next = new URLSearchParams();
    const safeQuery = sanitizeSearchValue(q);
    const safeLocation = sanitizeSearchValue(location);
    if (safeQuery) next.set("q", safeQuery);
    if (safeLocation) next.set("location", safeLocation);
    if (country) next.set("country", country);
    if (city) next.set("city", city);
    if (category) next.set("category", category);
    if (isMicro) next.set("is_micro", "true");
    router.push(`${pathname}?${next.toString()}`);
    runSearch(0);
  }

  function countryLabel(countryItem: CountryWithStats) {
    const knownNames: Record<string, string> = {
      pt: t.nav.browseCountries.portugal,
      es: t.nav.browseCountries.spain,
      fr: t.nav.browseCountries.france,
      de: t.nav.browseCountries.germany,
      it: t.nav.browseCountries.italy,
      nl: t.nav.browseCountries.netherlands,
    };
    return knownNames[countryItem.slug] || countryItem.name;
  }

  function categoryLabel(categoryItem: Category) {
    const knownNames: Record<string, string> = {
      restaurants: t.nav.browseCategories.restaurants,
      health: t.nav.browseCategories.health,
      "professional-services": t.nav.browseCategories.professional,
      retail: t.nav.browseCategories.retail,
      "home-services": t.nav.browseCategories.homeServices,
      beauty: t.nav.browseCategories.beauty,
    };
    return knownNames[categoryItem.slug] || categoryItem.name;
  }

  function discoveryHeading(template: string, value: string) {
    return template.replace("{country}", value);
  }

  function openCategory(categorySlug: string) {
    const next = new URLSearchParams();
    if (detectedCountry) next.set("country", detectedCountry.slug);
    next.set("category", categorySlug);
    router.push(`${pathname}?${next.toString()}`);
  }

  const canPrev = offset > 0;
  const canNext = offset + limit < total;

  return (
    <div className="bg-slate-50">
      {/* Full-width hero band */}
      <section className="relative isolate -mt-16 pt-16 bg-gradient-to-r from-[#0a3cff] to-[#0041b8] text-white">
        <div className="mx-auto max-w-6xl px-4 py-10">
          <h1 className="text-2xl font-semibold">
            {uiText.data["search_title"] || t.forms.search.title}
          </h1>
          <p className="mt-1 text-sm text-blue-100">
            {uiText.data["search_subtitle"] || t.forms.search.subtitle}
          </p>
        </div>
      </section>

      {/* Main content */}
      <div className="mx-auto max-w-6xl px-4 py-8">
        <div>
  
        <form
          onSubmit={handleSubmit}
          className="mb-6 grid gap-4 rounded-lg bg-white p-4 shadow-sm md:grid-cols-5"
        >
          <div className="md:col-span-2">
            <label className="mb-1 block text-sm font-medium text-slate-700">
              {t.forms.search.labels.search}
            </label>
            <BusinessAutocompleteInput
              value={q}
              onChange={setQ}
              lang={lang}
              ariaLabel={t.forms.search.labels.search}
              placeholder={t.forms.search.placeholders.search}
              inputClassName="w-full rounded-md border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400/40 focus:border-sky-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              {locationLabels[lang] || locationLabels.en}
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder={locationLabels[lang] || locationLabels.en}
              className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/40"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              {t.forms.search.labels.country}
            </label>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-white text-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400/40 focus:border-sky-400"
            >
              <option value="">{t.forms.search.options.allCountries}</option>
              {countries.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              {t.forms.search.labels.category}
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-white text-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400/40 focus:border-sky-400"
            >
              <option value="">{t.forms.search.options.allCategories}</option>
              {categories.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              {t.forms.search.labels.city}
            </label>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-white text-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400/40 focus:border-sky-400"
            >
              <option value="">{t.forms.search.options.allCities}</option>
              {(() => {
                // Deduplicate cities to prevent duplicate React keys
                // Create country-safe unique keys for future scalability
                const uniqueCities = Array.from(
                  new Map(
                    cities.map((c) => {
                      const citySlug = c.value.trim().toLowerCase();
                      // Extract country code from label format "City, Country"
                      const countryName = c.label.split(', ')[1] || '';
                      const countrySlug = countryName.toLowerCase().replace(/\s+/g, '-');
                      const uniqueKey = `${countrySlug}:${citySlug}`;
                      
                      return [uniqueKey, {
                        ...c,
                        value: citySlug,
                      }];
                    })
                  ).values()
                );
                
                return uniqueCities.map((c, index) => {
                  // Use a compound key that includes both country and city for uniqueness
                  const countryName = c.label.split(', ')[1] || '';
                  const countrySlug = countryName.toLowerCase().replace(/\s+/g, '-');
                  const uniqueKey = `${countrySlug}:${c.value}`;
                  
                  return (
                    <option key={uniqueKey} value={c.value}>
                      {c.label}
                    </option>
                  );
                });
              })()}
            </select>
          </div>

          <div className="flex items-center gap-2 md:col-span-1">
            <input
              id="micro"
              type="checkbox"
              checked={isMicro}
              onChange={(e) => setIsMicro(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <label
              htmlFor="micro"
              className="text-sm font-medium text-slate-700"
            >
              {t.forms.search.labels.microOnly}
            </label>
          </div>

          <div className="md:col-span-3 flex items-end justify-end">
            <button
              type="submit"
              className="inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
            >
              {loading ? t.forms.search.buttons.searching : t.forms.search.buttons.search}
            </button>
          </div>
        </form>

        {error && (
          <div className="mb-4 rounded-md bg-red-50 px-4 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        {!hasActiveSearch && !error && (
          <section className="space-y-8" aria-label={t.nav.discoveryAllEurope}>
            {discoveryLoading ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
                {t.forms.search.messages.loading}
              </div>
            ) : (
              <>
                <div>
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <h2 className="text-xl font-semibold text-slate-900">
                      {detectedCountry
                        ? discoveryHeading(t.nav.popularCategories, countryLabel(detectedCountry))
                        : t.nav.discoveryAllEurope}
                    </h2>
                    <Link href={`/${lang}/categories`} className="text-sm font-semibold text-blue-700 hover:underline">
                      {t.nav.viewAllCategories}
                    </Link>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                    {discoveryCategories.map((item) => (
                      <button
                        key={item.slug}
                        type="button"
                        onClick={() => openCategory(item.slug)}
                        className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm font-semibold text-slate-700 shadow-sm transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
                      >
                        {categoryLabel(item)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h2 className="text-xl font-semibold text-slate-900">
                    {detectedCountry
                      ? discoveryHeading(t.nav.businessesIn, countryLabel(detectedCountry))
                      : t.nav.discoveryAllEurope}
                  </h2>
                  <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                    {discoveryBusinesses.map((business) => (
                      <BusinessCard key={business.id} business={business as any} lang={lang} />
                    ))}
                  </div>
                </div>

                {discoveryCountries.length > 0 && (
                  <div>
                    <h2 className="text-xl font-semibold text-slate-900">{t.nav.exploreOtherCountries}</h2>
                    <div className="mt-4 flex flex-wrap gap-3">
                      {discoveryCountries.map((item) => (
                        <Link
                          key={item.slug}
                          href={`${pathname}?country=${encodeURIComponent(item.slug)}`}
                          className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
                        >
                          {countryLabel(item)}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* Results summary */}
        {total > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-slate-600">
              {total.toLocaleString()} {t.forms.search.messages.businesses}
              <span className="ml-2 text-xs text-slate-500">
                ({t.forms.search.messages.resultsSummary
                  .replace("{shown}", String(businesses.length))
                  .replace("{total}", String(total))})
              </span>
            </div>
            <DirectoryViewToggle value={view} onChange={changeView} />
          </div>

        )}

        {(q || location) && (
          <p className="mb-4 text-sm text-slate-600">
            {q && <span>“{q}”</span>}
            {q && location && <span className="mx-1">{t.forms.search.messages.in}</span>}
            {location && <span>{location}</span>}
          </p>
        )}

        {fallbackMessage && (
          <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {fallbackMessage}
          </div>
        )}

        {hasActiveSearch && loading && businesses.length === 0 && (
          <div className="rounded-md border border-slate-200 bg-white p-4 text-sm text-slate-500">
            {t.forms.search.messages.loading}
          </div>
        )}

        {countryDiscovery ? <CountryDiscoveryHub data={countryDiscovery} lang={lang} view={view} /> : hasActiveSearch && <DirectoryBusinessSections businesses={businesses} view={view} lang={lang} />}

        {hasActiveSearch && !countryDiscovery && <div className="space-y-4">
          {!loading && businesses.length === 0 && !error && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <div className="text-4xl mb-4">{t.forms.search.messages.noResultsIcon}</div>
              <div className="text-sm text-slate-500">
                {t.forms.search.messages.noResults}
              </div>
              <div className="text-xs text-slate-400 mt-1">
                {t.forms.search.messages.noResultsHint}
              </div>
            </div>
          )}
        </div>}

        {hasActiveSearch && !countryDiscovery && <div className="mt-6 flex items-center justify-between">
          <button
            type="button"
            disabled={!canPrev || loading}
            onClick={() => runSearch(Math.max(0, offset - limit))}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${
              canPrev && !loading
                ? "bg-white text-slate-700 border border-slate-300 hover:bg-slate-50"
                : "bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed"
            }`}
          >
            {t.forms.search.pagination.previous}
          </button>
          <div className="text-xs text-slate-500">
            {t.forms.search.messages.pageSummary
              .replace("{page}", String(Math.floor(offset / limit) + 1))
              .replace("{total}", String(total === 0 ? 1 : Math.ceil(total / limit)))}
          </div>
          <button
            type="button"
            disabled={!canNext || loading}
            onClick={() => runSearch(offset + limit)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${
              canNext && !loading
                ? "bg-white text-slate-700 border border-slate-300 hover:bg-slate-50"
                : "bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed"
            }`}
          >
            {t.forms.search.pagination.next}
          </button>
        </div>}

        {hasActiveSearch && (recommendationLoading || recommendationGroups.length > 0) && (
          <section className="mt-12 space-y-10" aria-label={(recommendationCopy[lang] || recommendationCopy.en).heading}>
            {recommendationLoading && recommendationGroups.length === 0 && <p className="text-sm text-slate-500">{recommendationLoadingCopy[lang] || recommendationLoadingCopy.en}</p>}
            {recommendationGroups.map((group) => <div key={group.key}><h2 className="text-2xl font-semibold text-slate-900">{group.title}</h2><div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">{group.businesses.map((business) => <SearchRecommendationCard key={business.id} business={business} lang={lang} />)}</div></div>)}
          </section>
        )}
        </div>
      </div>
    </div>
  );
}
