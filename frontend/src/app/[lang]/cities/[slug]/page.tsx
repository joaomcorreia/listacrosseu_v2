import { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import Layout from "@/components/Layout";
import StructuredData from "@/components/StructuredData";
import { generateBreadcrumbSchema } from "@/lib/schema";
import { generateSEO } from "@/lib/seo";
import CityPageClient from "./CityPageClient";
import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import { discardFetchResponseBody } from "@/lib/discard-fetch-response-body";
import { PUBLIC_SITE_URL } from "@/lib/env.public";
import { localizedCityPath, localizedPath, reservedApplicationPath } from "@/lib/localized-routes";
import { localizedLocationAlternates, matchesLocalizedValue } from "@/lib/location-pages";

interface Props {
  params: Promise<{ 
    lang: string; 
    slug: string; 
  }>;
}

type CitySummary = {
  id: number;
  name: string;
  slug: string;
  localized_name?: string;
  localized_slug?: string;
  country?: {
    id: number;
    name: string;
    slug: string;
    localized_name?: string;
    localized_slug?: string;
  };
  businessCount?: number;
};

async function fetchCityBySlug(slug: string, lang: string): Promise<CitySummary | null> {
  try {
    const baseUrl = INTERNAL_BACKEND_URL;
    const response = await fetch(`${baseUrl}/api/listings/cities/?lang=${encodeURIComponent(lang)}`, {
      next: { revalidate: 3600 },
    });

    if (!response.ok) {
      await discardFetchResponseBody(response);
      throw new Error(`Failed to fetch cities: ${response.status}`);
    }

    const cities = (await response.json()) as CitySummary[];
    return cities.find((city) => matchesLocalizedValue(slug, [city.slug, city.localized_slug, city.name, city.localized_name])) || null;
  } catch (error) {
    console.error("Error fetching city:", error);
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, slug } = await params;
  const city = await fetchCityBySlug(slug, lang);

  if (!city) {
    return {};
  }

  const cityName = city.localized_name || city.name;
  const countryName = city.country?.localized_name || city.country?.name || "";
  const canonicalSlug = city.localized_slug || city.slug;
  const businessCount = city.businessCount || "many";
  const hreflangPaths = city.country ? await localizedLocationAlternates({ kind: "city", country: city.country, city }) : {};

  return generateSEO(
    {
      title: `Businesses in ${cityName}, ${countryName} - Local Directory`,
      description: `Discover ${businessCount} local businesses and services in ${cityName}, ${countryName}. Find verified companies, contact details, and professional services in your area.`,
      canonical: localizedCityPath(lang, city.country?.localized_slug || city.country?.slug || "", canonicalSlug),
      hreflangPath: localizedCityPath(lang, city.country?.localized_slug || city.country?.slug || "", canonicalSlug),
      hreflangPaths,
      keywords: [
        `businesses ${cityName}`,
        `${cityName} directory`,
        `services ${cityName}`,
        countryName,
        "local business",
        "EU directory",
      ],
    },
    lang,
  );
}

export default async function CityPage({ params }: Props) {
  const { lang, slug } = await params;
  const reservedPath = reservedApplicationPath(lang, slug);
  if (reservedPath) permanentRedirect(reservedPath);
  const city = await fetchCityBySlug(slug, lang);
  if (city?.localized_slug && city.localized_slug !== slug) {
    permanentRedirect(localizedCityPath(lang, city.country?.localized_slug || city.country?.slug || "", city.localized_slug));
  }
  
  // Known slug corrections for legacy URLs
  const SLUG_FIXES: { [key: string]: string } = {
    'vilanovadegaia': 'vila-nova-de-gaia',
    // Add more as needed
  };
  
  // Check if this is an incorrect slug that needs correction
  if (SLUG_FIXES[slug]) {
    const correctSlug = SLUG_FIXES[slug];
    const correctedCity = city || await fetchCityBySlug(correctSlug, lang);
    if (correctedCity?.country) permanentRedirect(localizedCityPath(lang, correctedCity.country.localized_slug || correctedCity.country.slug, correctedCity.localized_slug || correctedCity.slug));
  }
  
  // Simple validation - ensure slug exists
  if (!slug || slug.length === 0) {
    notFound();
  }

  if (city?.country) {
    permanentRedirect(localizedCityPath(lang, city.country.localized_slug || city.country.slug, city.localized_slug || city.slug));
  }

  const baseUrl = PUBLIC_SITE_URL;
  const breadcrumbs = [
    { name: "Home", url: `${baseUrl}${localizedPath(lang, "home")}` },
    { name: "Cities", url: `${baseUrl}${localizedPath(lang, "cities")}` },
  ];

  if (city?.country?.name) {
    breadcrumbs.push({
      name: city.country.localized_name || city.country.name,
      url: `${baseUrl}/${localizedCityPath(lang, city.country.localized_slug || city.country.slug, "")}`,
    });
  }

  breadcrumbs.push({
    name: city?.localized_name || city?.name || slug,
    url: `${baseUrl}/${localizedCityPath(lang, city?.country?.localized_slug || city?.country?.slug || "", city?.localized_slug || city?.slug || slug)}`,
  });
  
  return (
    <>
      <StructuredData data={generateBreadcrumbSchema(breadcrumbs)} />
      <Layout headerVariant="overlay">
        <CityPageClient lang={lang} slug={slug} />
      </Layout>
    </>
  );
}

