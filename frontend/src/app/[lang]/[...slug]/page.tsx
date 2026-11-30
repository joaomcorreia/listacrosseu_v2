import { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { fetchBusinessDetail } from "@/lib/api";
import { BusinessDetailPageClient } from "@/components/business/BusinessDetailPageClient";
import Layout from "@/components/Layout";
import { getBusinessCanonicalPath, matchesCanonicalBusinessLocation } from "@/lib/businessUrls";
import { canonicalBusinessRedirectTarget, matchesCanonicalBusinessPath } from "@/lib/canonical-business-path";
import DeferredBusinessDiscovery from '@/components/business/DeferredBusinessDiscovery';
import { INTERNAL_BACKEND_URL } from '@/lib/env.server';
import { discardFetchResponseBody } from '@/lib/discard-fetch-response-body';
import { findCountry, localizedLocationAlternates, resolveLocationPath } from '@/lib/location-pages';
import CityPageClient from '../cities/[slug]/CityPageClient';
import CountryCategoryPageClient from '@/components/CountryCategoryPageClient';
import CountryCategoryServerResults from '@/components/CountryCategoryServerResults';
import CountryPageClient from '@/components/CountryPageClient';
import { localizedCityPath, localizedCountryPath, localizedSegment } from '@/lib/localized-routes';
import { PUBLIC_SITE_URL } from '@/lib/env.public';
import { businessHreflangLanguages, isBusinessIndexable } from '@/lib/business-seo';
import { localizedResolvedCategoryPath, localizedResolvedCityCategoryPath } from '@/lib/location-pages';
import LandingPageClient from '@/components/LandingPageClient';

type Props = {
  params: Promise<{
    lang: string;
    slug: string[];
  }>;
};

const LANDING_CATEGORY_SEGMENTS = new Set(["categories", "categorias", "categories", "categorieen", "kategorien"]);

function isLandingPath(segments: string[]) {
  return (segments.length === 3 || segments.length === 4) && LANDING_CATEGORY_SEGMENTS.has(segments[segments.length - 2]);
}

async function businessHreflangs(business: Awaited<ReturnType<typeof fetchBusinessDetail>>): Promise<Record<string, string>> {
  const languages = businessHreflangLanguages(business);
  const entries = await Promise.all(languages.map(async (language) => {
    try {
      const localized = await fetchBusinessDetail({ slug: business.slug, lang: language });
      return [language, getBusinessCanonicalPath(localized, language)] as const;
    } catch {
      return null;
    }
  }));
  return Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => entry !== null));
}

// Helper function to resolve business from URL segments
async function resolveBusiness(segments: string[], lang: string) {
  // New canonical format is [country, city, business]. Keep the old two/three
  // segment lookup as a resolver fallback for legacy links and town records.
  if (segments.length < 2 || segments.length > 3) {
    return null;
  }

  // Exclude known static routes from business resolution
  const staticRoutes = ['about', 'admin', 'ai-visibility', 'blog', 'business', 'businesses', 'business-visibility', 'categories', 'check-email', 'cities', 'claim', 'cookies', 'countries', 'dashboard', 'forgot-password', 'generated', 'generated-business-website', 'get-found-online', 'how-it-works', 'list-your-business', 'locations', 'login', 'places', 'premium-preview', 'pricing', 'privacy', 'promote-your-business-free', 'reset-password', 'search', 'signup', 'terms', 'towns', 'verify', 'verify-account'];
  if (staticRoutes.includes(segments[0])) {
    return null;
  }

  const [citySlug, locationOrBusiness, businessSlug] = segments;
  
  try {
    if (segments.length === 3) {
      // Prefer an exact API canonical match before resolving translated
      // location aliases. Ambiguous public slugs remain rejected by the API;
      // the location-ID lookup below handles those safely.
      try {
        const direct = await fetchBusinessDetail({ slug: businessSlug, lang });
        if (direct.canonical_path === `/${lang}/${segments.join('/')}`) {
          return { business: direct, isCanonical: true };
        }
      } catch { /* Resolve duplicate or legacy slugs through stable location IDs. */ }

      const location = await resolveLocationPath([citySlug, locationOrBusiness], lang);
      if (!location || location.kind !== "city") {
        // Search-only listings may be absent from passive city indexes while
        // remaining directly accessible by their published canonical URL.
        try {
          const business = await fetchBusinessDetail({ slug: businessSlug, lang });
          if (matchesCanonicalBusinessPath(business, lang, segments[0], segments[1], businessSlug)) {
            return { business, isCanonical: true };
          }
        } catch { /* An unresolved or unpublished listing remains not found. */ }
        return null;
      }
      const reservedBusinessSegments = ["categories", "categorias", "categorieen", "kategorien"];
      if (reservedBusinessSegments.includes(businessSlug)) return null;
      // Scope ambiguous public slugs by stable location IDs, not translated
      // display slugs. Canonical-path validation below still guards the route.
      const business = await fetchBusinessDetail({
        slug: businessSlug,
        lang,
        countryId: location.country.id,
        cityId: location.city.id,
      });
      if (!matchesCanonicalBusinessLocation(business, lang,
        location.country.localized_slug || location.country.slug,
        location.city.localized_slug || location.city.slug)) return null;
      return { business, isCanonical: true };
    }
    if (segments.length === 2) {
      // Localized canonical business URLs use /{localized-business-segment}/{slug}.
      // Resolve by the stable API slug and accept only the exact canonical path.
      if (segments[0] === localizedSegment(lang, 'business')) {
        const localizedBusiness = await fetchBusinessDetail({ slug: segments[1], lang });
        if (localizedBusiness.canonical_path === `/${lang}/${segments.join('/')}`) {
          return { business: localizedBusiness, isCanonical: true };
        }
      }
      // Format: /[city]/[business]
      const legacyCountry = await findCountry(citySlug, lang);
      const business = await fetchBusinessDetail({
        slug: locationOrBusiness,
        lang,
        ...(legacyCountry ? { countrySlug: legacyCountry.localized_slug || legacyCountry.slug } : {}),
      });

      if (business.city?.slug === citySlug) {
        return { business, isCanonical: true };
      }
      // Older links sometimes omitted the city segment and used
      // /{country}/{business}. Redirect only after both relations are verified.
      if (legacyCountry && business.city?.id && business.country?.id === legacyCountry.id) {
        return { business, isCanonical: false };
      }
      return null;
    } else {
      // Format: /[city]/[location]/[business] 
      const business = await fetchBusinessDetail({ slug: businessSlug, lang });
      
      // Verify business belongs to this city and location
      if (business.city?.slug !== citySlug || business.town?.slug !== locationOrBusiness) {
        return null;
      }
      
      return { business, isCanonical: true };
    }
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, slug } = await params;
  if (isLandingPath(slug)) {
    const countrySlug = slug[0]; const landingSlug = slug[slug.length - 1];
    const cityQuery = slug.length === 4 ? `&city=${encodeURIComponent(slug[1])}` : '';
    const response = await fetch(`${INTERNAL_BACKEND_URL}/api/content/landing/${encodeURIComponent(countrySlug)}/${encodeURIComponent(landingSlug)}/?lang=${lang}${cityQuery}`, { cache: 'no-store' });
      if (!response.ok) await discardFetchResponseBody(response);
    if (response.ok) { const page = await response.json(); return { title: page.seo_title || page.title, description: page.meta_description, alternates: { canonical: page.url } }; }
  }
  const location = await resolveLocationPath(slug, lang);
  if (location) {
    const countrySlug = location.country.localized_slug || location.country.slug;
    const citySlug = location.kind === "city" || location.kind === "city-category"
      ? location.city.localized_slug || location.city.slug
      : "";
    if (location.kind === "country") {
      const path = localizedCountryPath(lang, countrySlug);
      return { title: `Businesses in ${location.country.localized_name || location.country.name}`, alternates: { canonical: path, languages: await localizedLocationAlternates(location) } };
    }
    const path = location.kind === "city"
      ? localizedCityPath(lang, countrySlug, citySlug)
      : location.kind === "country-category"
        ? localizedResolvedCategoryPath(lang, countrySlug, location.category)
        : localizedResolvedCityCategoryPath(lang, countrySlug, citySlug, location.category);
    const titleName = location.kind === "city" || location.kind === "city-category"
      ? location.city.localized_name || location.city.name
      : location.country.localized_name || location.country.name;
    let robots;
    if (location.kind === "country-category" || location.kind === "city-category") {
      const query = new URLSearchParams({ country: location.country.slug, category: location.category.slug, limit: "1" });
      if (!location.category.parent_id) query.set("include_children", "1");
      if (location.kind === "city-category") query.set("city", location.city.slug);
      const response = await fetch(`${INTERNAL_BACKEND_URL}/api/listings/businesses/search/?${query.toString()}`, { cache: "no-store" });
        if (!response.ok) await discardFetchResponseBody(response);
      const result = response.ok ? await response.json() as { total?: number } : { total: 0 };
      let indexingMode: "auto" | "index" | "noindex" = "auto";
      try {
        const contentResponse = await fetch(`${INTERNAL_BACKEND_URL}/api/content/country-category/${encodeURIComponent(location.country.slug)}/${encodeURIComponent(location.category.slug)}/?lang=${encodeURIComponent(lang)}`, { cache: "no-store" });
          if (!contentResponse.ok) await discardFetchResponseBody(contentResponse);
        if (contentResponse.ok) indexingMode = ((await contentResponse.json()) as { indexing_mode?: "auto" | "index" | "noindex" }).indexing_mode || "auto";
      } catch { /* automatic mode remains the safe default */ }
      robots = { index: indexingMode === "index" || (indexingMode === "auto" && Number(result.total || 0) >= 5), follow: true };
    }
    return { title: `Businesses in ${titleName}`, robots, alternates: { canonical: path, languages: await localizedLocationAlternates(location) } };
  }
  const result = await resolveBusiness(slug, lang);

  if (!result) {
    return {
      title: "Business Not Found | ListAcrossEU",
      description: "The requested business could not be found.",
    };
  }

  const { business } = result;
  const title = `${business.name} | ListAcross EU`;
  
  let description: string;
  if (business.tier === "free") {
      description = `${business.name} - ${business.category?.name || "Business"}${business.city?.name || business.country?.name ? ` in ${business.city?.name || business.country?.name}` : ""}. Find contact details on ListAcrossEU.`;
  } else {
    description = business.description 
      ? business.description.slice(0, 160) + (business.description.length > 160 ? "..." : "")
      : `${business.name} - ${business.category?.name || "Business"}${business.city?.name || business.country?.name ? ` in ${business.city?.name || business.country?.name}` : ""}. Find contact details on ListAcrossEU.`;
  }

  const canonicalPath = getBusinessCanonicalPath(business, lang);
  return {
    title,
    description,
    alternates: {
      canonical: canonicalPath,
      languages: await businessHreflangs(business),
    },
    openGraph: {
      title,
      description,
      type: "website",
      url: getBusinessCanonicalPath(business, lang),
      images: business.logo_url ? [
        {
          url: business.logo_url,
          width: 800,
          height: 600,
          alt: `${business.name} logo`,
        }
      ] : [],
    },
    twitter: {
      card: "summary",
      title,
      description,
      images: business.logo_url ? [business.logo_url] : [],
    },
    ...(isBusinessIndexable(business) ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function LocationBusinessPage({ params }: Props) {
  const { lang, slug } = await params;
  if (isLandingPath(slug)) {
    const countrySlug = slug[0]; const landingSlug = slug[slug.length - 1];
    const cityQuery = slug.length === 4 ? `&city=${encodeURIComponent(slug[1])}` : '';
    const response = await fetch(`${INTERNAL_BACKEND_URL}/api/content/landing/${encodeURIComponent(countrySlug)}/${encodeURIComponent(landingSlug)}/?lang=${lang}${cityQuery}`, { cache: 'no-store' });
      if (!response.ok) await discardFetchResponseBody(response);
    if (response.ok) return <Layout><LandingPageClient page={await response.json()} /></Layout>;
  }
  const location = await resolveLocationPath(slug, lang);
  if (location) {
    const countrySlug = location.country.localized_slug || location.country.slug;
    const citySlug = location.kind === "city" || location.kind === "city-category"
      ? location.city.localized_slug || location.city.slug
      : "";
    const canonicalLocationPath = location.kind === "country"
      ? localizedCountryPath(lang, countrySlug)
      : location.kind === "city"
        ? localizedCityPath(lang, countrySlug, citySlug)
        : location.kind === "country-category"
          ? localizedResolvedCategoryPath(lang, countrySlug, location.category)
          : localizedResolvedCityCategoryPath(lang, countrySlug, citySlug, location.category);
    if (canonicalLocationPath !== `/${lang}/${slug.join('/')}`) permanentRedirect(canonicalLocationPath);
    if (location.kind === "country-category" || location.kind === "city-category") {
      const query = new URLSearchParams({
        country: location.country.slug,
        category: location.category.slug,
        limit: "1",
      });
      if (!location.category.parent_id) query.set("include_children", "1");
      if (location.kind === "city-category") query.set("city", location.city.slug);
      const response = await fetch(`${INTERNAL_BACKEND_URL}/api/listings/businesses/search/?${query.toString()}`, { cache: "no-store" });
        if (!response.ok) await discardFetchResponseBody(response);
      const result = response.ok ? await response.json() as { total?: number } : { total: 0 };
      if (!Number(result.total || 0)) notFound();
      if (location.kind === "country-category") {
        const groupsQuery = new URLSearchParams({ country: location.country.slug, category: location.category.slug, lang });
        if (!location.category.parent_id) groupsQuery.set("include_children", "1");
        const groupsResponse = await fetch(`${INTERNAL_BACKEND_URL}/api/listings/businesses/country-category-groups/?${groupsQuery.toString()}`, { cache: "no-store" });
          if (!groupsResponse.ok) await discardFetchResponseBody(groupsResponse);
        const groups = groupsResponse.ok ? await groupsResponse.json() : null;
        return <Layout><CountryCategoryPageClient
          lang={lang}
          country={location.country}
          category={location.category}
          listingCount={Number(result.total || 0)}
          initialCityGroups={groups}
          serverResults={groups ? <CountryCategoryServerResults lang={lang} groups={groups} categoryName={location.category.name} /> : undefined}
        /></Layout>;
      }
    }
    if (location.kind === "country") {
      return <Layout><CountryPageClient countrySlug={countrySlug} /></Layout>;
    }
    if (location.kind === "city") {
      const cityQuery = new URLSearchParams({
        country: location.country.slug,
        city: location.city.slug,
        limit: "20",
        offset: "0",
      });
      const cityResponse = await fetch(`${INTERNAL_BACKEND_URL}/api/listings/businesses/search/?${cityQuery.toString()}`, { cache: "no-store" });
        if (!cityResponse.ok) await discardFetchResponseBody(cityResponse);
      const cityData = cityResponse.ok ? await cityResponse.json() as { results?: unknown[]; total?: number; offset?: number } : null;
      return <Layout><CityPageClient
        lang={lang}
        slug={location.city.localized_slug || location.city.slug}
        countrySlug={location.country.localized_slug || location.country.slug}
        cityName={location.city.localized_name || location.city.name}
        initialData={cityData ? { businesses: cityData.results as any[] || [], total: Number(cityData.total || 0), offset: Number(cityData.offset || 0), cityName: location.city.localized_name || location.city.name } : undefined}
      /></Layout>;
    }
    const cityCategoryQuery = new URLSearchParams({ country: location.country.slug, category: location.category.slug, limit: "24" });
    if (!location.category.parent_id) cityCategoryQuery.set("include_children", "1");
    if (location.kind === "city-category") cityCategoryQuery.set("city", location.city.slug);
    const initialBusinessesResponse = await fetch(`${INTERNAL_BACKEND_URL}/api/listings/businesses/search/?${cityCategoryQuery.toString()}`, { cache: "no-store" });
      if (!initialBusinessesResponse.ok) await discardFetchResponseBody(initialBusinessesResponse);
    const initialBusinesses = initialBusinessesResponse.ok ? await initialBusinessesResponse.json() : null;
    return <Layout><CountryCategoryPageClient
      lang={lang}
      country={location.country}
      category={location.category}
      listingCount={0}
      citySlug={location.kind === "city-category" ? location.city.localized_slug || location.city.slug : undefined}
      initialBusinesses={location.kind === "city-category" ? initialBusinesses : null}
    /></Layout>;
  }
  const result = await resolveBusiness(slug, lang);

  if (!result) {
    notFound();
  }

  const { business, isCanonical } = result;
  const currentPath = `/${lang}/${slug.join('/')}`;
  const canonicalPath = getBusinessCanonicalPath(business, lang);

  // If the current URL doesn't match the canonical path, redirect
  if (!isCanonical || currentPath !== canonicalPath) {
    const redirectTarget = canonicalBusinessRedirectTarget(currentPath, canonicalPath);
    if (redirectTarget) permanentRedirect(redirectTarget);
  }

  // Generate JSON-LD structured data (server-side)
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: business.name,
    description: business.description || `${business.name} - ${business.category?.name || "Business"}`,
    ...(business.category && {
      "@type": business.category.name.toLowerCase().includes("restaurant") ? "Restaurant" : "LocalBusiness",
    }),
    address: business.address ? {
      "@type": "PostalAddress",
      streetAddress: business.address_line1 || business.address,
      addressLocality: business.city?.name,
      ...(business.country?.name && { addressCountry: business.country.name }),
      postalCode: business.postal_code,
    } : undefined,
    telephone: business.phone || undefined,
    url: `${PUBLIC_SITE_URL}${canonicalPath}`,
    image: business.logo_url || business.image_url || undefined,
    ...(business.latitude && business.longitude && {
      geo: {
        "@type": "GeoCoordinates",
        latitude: business.latitude,
        longitude: business.longitude,
      },
    }),
    ...(business.tier === 'premium' && business.premium_sidebar?.services && {
      hasOfferCatalog: {
        "@type": "OfferCatalog",
        name: "Services",
        itemListElement: business.premium_sidebar.services.map((service: string, index: number) => ({
          "@type": "Offer",
          name: service,
          position: index + 1,
        }))
      }
    }),
  };

  // Clean up undefined fields
  Object.keys(jsonLd).forEach(key => 
    jsonLd[key as keyof typeof jsonLd] === undefined && delete jsonLd[key as keyof typeof jsonLd]
  );



  return (
    <Layout microsite={Boolean(business.claimed_listing_published)}>
      {/* JSON-LD structured data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      
      <BusinessDetailPageClient business={business} lang={lang} discoverySlot={<DeferredBusinessDiscovery business={business} lang={lang} />} />
    </Layout>
  );
}
