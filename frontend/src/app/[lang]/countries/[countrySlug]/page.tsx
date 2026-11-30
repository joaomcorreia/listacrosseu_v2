import Layout from "@/components/Layout";
import CountryPageClient from "@/components/CountryPageClient";
import StructuredData from "@/components/StructuredData";
import { generateBreadcrumbSchema } from "@/lib/schema";
import { generateSEO } from "@/lib/seo";
import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import { discardFetchResponseBody } from "@/lib/discard-fetch-response-body";
import { PUBLIC_SITE_URL } from "@/lib/env.public";
import { notFound, permanentRedirect } from "next/navigation";
import { localizedCountryPath, localizedPath } from "@/lib/localized-routes";
import { localizedLocationAlternates, matchesLocalizedValue } from "@/lib/location-pages";

interface CountryPageProps {
  params: Promise<{
    lang: string;
    countrySlug: string;
  }>;
}

type CountrySummary = {
  id: number;
  name: string;
  slug: string;
  code?: string;
  localized_name?: string;
  localized_slug?: string;
  business_count?: number;
};

async function fetchCountry(countrySlug: string, lang: string): Promise<CountrySummary | null> {
  try {
    const baseUrl = INTERNAL_BACKEND_URL;
    const response = await fetch(`${baseUrl}/api/listings/countries/?lang=${encodeURIComponent(lang)}`, {
      next: { revalidate: 3600 },
    });

    if (!response.ok) {
      await discardFetchResponseBody(response);
      throw new Error(`Failed to fetch countries: ${response.status}`);
    }

    const countries = (await response.json()) as CountrySummary[];
    return countries.find((country) => matchesLocalizedValue(countrySlug, [country.slug, country.localized_slug, country.name, country.localized_name, country.code])) || null;
  } catch (error) {
    console.error("Error fetching country:", error);
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string; countrySlug: string }>;
}) {
  const { lang, countrySlug } = await params;
  const country = await fetchCountry(countrySlug, lang);
  if (!country) notFound();

  const countryName = country?.name || countrySlug;
  const title = `Businesses in ${countryName}`;
  const description = `Find local businesses and services in ${countryName} on ListAcross EU. Browse listed businesses by city and category.`;
  const canonicalPath = localizedCountryPath(lang, country.localized_slug || country.slug);
  const hreflangPaths = await localizedLocationAlternates({ kind: "country", country });

  return generateSEO(
    {
      title,
      description,
      canonical: canonicalPath,
      hreflangPath: canonicalPath,
      hreflangPaths,
      keywords: [
        "business directory",
        "local businesses",
        "services",
        countryName,
        "ListAcross EU",
      ],
    },
    lang,
  );
}

export default async function CountryPage({ params }: CountryPageProps) {
  const { lang, countrySlug } = await params;
  const country = await fetchCountry(countrySlug, lang);
  if (!country) notFound();
  const resolvedCountry = country;

  permanentRedirect(localizedCountryPath(lang, resolvedCountry.localized_slug || resolvedCountry.slug));

  const baseUrl = PUBLIC_SITE_URL;
  const breadcrumbs = [
    { name: "Home", url: `${baseUrl}/${lang}` },
    { name: "Countries", url: `${baseUrl}${localizedPath(lang, "countries")}` },
    {
      name: country?.name || countrySlug,
      url: `${baseUrl}${localizedCountryPath(lang, resolvedCountry.localized_slug || resolvedCountry.slug)}`,
    },
  ];

  return (
    <Layout>
      <StructuredData data={generateBreadcrumbSchema(breadcrumbs)} />
      <CountryPageClient countrySlug={countrySlug} />
    </Layout>
  );
}

