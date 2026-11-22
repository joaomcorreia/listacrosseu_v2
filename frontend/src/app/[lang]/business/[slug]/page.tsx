import { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import Layout from "@/components/Layout";
import TopHeader from "@/components/TopHeader";
import { BusinessDetailPageClient } from "@/components/business/BusinessDetailPageClient";
import StructuredData from "@/components/StructuredData";
import { generateBreadcrumbSchema, generateBusinessSchema } from "@/lib/schema";
import { generateSEO } from "@/lib/seo";
import { INTERNAL_BACKEND_URL } from '@/lib/env.server';
import type { BusinessDetail } from '@/lib/api';
import { PUBLIC_SITE_URL } from "@/lib/env.public";
import { getBusinessCanonicalPath } from "@/lib/businessUrls";
import { canonicalBusinessRedirectTarget } from "@/lib/canonical-business-path";
import { getReadyBusinessLanguagePaths } from "@/lib/ready-business-language-paths";
import { fetchBusinessDiscovery } from '@/lib/business-discovery';
import { localizedCountryPath, localizedCityPath } from '@/lib/localized-routes';

type Business = BusinessDetail;
const BUSINESS_LANGUAGES = ["en", "fr", "de", "es", "pt", "nl"] as const;

async function businessHreflangs(business: Business): Promise<Record<string, string>> {
  const languages = business.claimed_listing_published ? business.site_languages?.ready || [] : BUSINESS_LANGUAGES;
  const entries = await Promise.all(languages.map(async (language) => {
    const localized = await fetchBusiness(business.slug, language);
    return localized ? [language, getBusinessCanonicalPath(localized, language)] as const : null;
  }));
  return Object.fromEntries(entries.filter((entry): entry is readonly [typeof BUSINESS_LANGUAGES[number], string] => entry !== null));
}

async function fetchBusiness(slug: string, lang = "en"): Promise<Business | null> {
  try {
    const baseUrl = INTERNAL_BACKEND_URL;
    const response = await fetch(`${baseUrl}/api/listings/businesses/${slug}/?lang=${encodeURIComponent(lang)}&include_localized_paths=1`, {
      // Enable ISR (Incremental Static Regeneration)
      cache: "no-store",
    });

    if (!response.ok) {
      if (response.status === 404) {
        return null;
      }
      throw new Error(`Failed to fetch business: ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    console.error("Error fetching business:", error);
    return null;
  }
}

export default async function BusinessDetailPage({
  params,
}: {
  params: Promise<{ lang: string; slug: string }>;
}) {
  const { lang, slug } = await params;

  const business = await fetchBusiness(slug, lang);

  if (!business) {
    notFound();
  }

  if (business.claimed_listing_published && !business.site_languages?.ready?.includes(lang)) {
    const sourceLanguage = business.site_languages?.primary;
    const sourcePath = sourceLanguage && business.localized_paths?.[sourceLanguage];
    if (sourcePath?.startsWith(`/${sourceLanguage}/`)) permanentRedirect(sourcePath);
    notFound();
  }

  const canonicalPath = getBusinessCanonicalPath(business, lang);
  const redirectTarget = canonicalBusinessRedirectTarget(`/${lang}/business/${slug}`, canonicalPath);
  if (redirectTarget) permanentRedirect(redirectTarget);

  const discovery = await fetchBusinessDiscovery(business, lang);
  const micrositeLanguagePaths = await getReadyBusinessLanguagePaths(business);

  const baseUrl = PUBLIC_SITE_URL;
  const breadcrumbs = [
    { name: "Home", url: `${baseUrl}/${lang}` },
    { name: "Countries", url: `${baseUrl}/${lang}/countries` },
  ];

  if (business.country?.name) {
    breadcrumbs.push({
      name: business.country.name,
      url: `${baseUrl}${localizedCountryPath(lang, business.country.localized_slug || business.country.slug)}`,
    });
  }

  if (business.city?.name && business.country) {
    breadcrumbs.push({
      name: business.city.localized_name || business.city.name,
      url: `${baseUrl}${localizedCityPath(lang, business.country.localized_slug || business.country.slug, business.city.localized_slug || business.city.slug)}`,
    });
  }

  breadcrumbs.push({
    name: business.name,
    url: `${baseUrl}${canonicalPath}`,
  });

  return (
    <>
      <StructuredData data={generateBusinessSchema(business, lang)} />
      <StructuredData data={generateBreadcrumbSchema(breadcrumbs)} />
      <TopHeader />
      <Layout withTopHeader
        microsite={Boolean(business.claimed_listing_published)}
        micrositeLanguages={business.site_languages?.ready || []}
        micrositeLanguagePaths={micrositeLanguagePaths}>
        <BusinessDetailPageClient business={business} lang={lang} discovery={discovery} />
      </Layout>
    </>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string; slug: string }>;
}): Promise<Metadata> {
  const { lang, slug } = await params;
  const business = await fetchBusiness(slug, lang);

  if (!business) {
    return {
      title: "Business Not Found | ListAcross EU",
    };
  }

  const cityName = business.city?.name || "";
  const countryName = business.country?.name || "";
  const categoryName = business.category?.name || "Business";

  const titleBase = business.name;
  const description =
    business.description ||
    `${categoryName} in ${cityName || countryName}. Professional services and reliable business information on ListAcross EU.`;

  const canonicalPath = getBusinessCanonicalPath(business, lang);

  const seo = generateSEO({ title: titleBase, description, canonical: canonicalPath, ogImage: business.logo_url || business.image_url, keywords: business.keywords?.length ? business.keywords : ["business directory", "local business", "services", "ListAcross EU", countryName].filter(Boolean) as string[] }, lang);
  const isUncategorized = business.category?.slug === "uncategorized";
  return { ...seo, ...(isUncategorized ? { robots: { index: false, follow: true } } : {}), alternates: { ...(seo.alternates || {}), canonical: canonicalPath, languages: await businessHreflangs(business) } };
}

