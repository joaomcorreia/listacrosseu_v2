import { HomepageCountries } from '@/components/HomepageCountries';
import { fetchPublicCountries } from '@/lib/geographic-index';
import Layout from "@/components/Layout";
import SectionRenderer from "@/components/sections/SectionRenderer";
import AdPlaceholder from "@/components/ads/AdPlaceholder";
import { fetchPage, type PageData } from "@/lib/api";
import { isSupportedLanguage } from "@/lib/lang";
import { notFound } from "next/navigation";
import { isHomepageCmsSectionRendered } from "@/lib/homepage-sections";

interface HomeLangPageProps {
  params: Promise<{
    lang: string;
  }>;
  searchParams?: Promise<{
    account_deleted?: string;
  }>;
}

export default async function HomeLangPage({ params, searchParams }: HomeLangPageProps) {
  let pageData: PageData;
  const { lang } = await params;
  const query = searchParams ? await searchParams : {};
  if (!isSupportedLanguage(lang)) notFound();
  
  try {
    pageData = await fetchPage('home', lang);
  } catch (error) {
    console.error('Failed to fetch homepage content:', error);
    // Fallback to a basic error page
    return (
      <>
        <Layout headerVariant="overlay">
          <div className="min-h-screen flex items-center justify-center">
            <div className="text-center">
              <h1 className="text-2xl font-bold text-gray-900 mb-4">
                Unable to load page content
              </h1>
              <p className="text-gray-600">
                Please try again later or contact support.
              </p>
            </div>
          </div>
        </Layout>
      </>
    );
  }

  // Claimed businesses are an optional homepage enhancement; a discovery/API
  // failure must not prevent the normal homepage from rendering.
  
  // Filter and sort active sections
  const activeSections = pageData.sections
    .filter(section => isHomepageCmsSectionRendered(section))
    .sort((a, b) => a.order - b.order);

  const countries = await fetchPublicCountries(lang).catch(()=>[]);
  return (
    <HomepageCountries lang={lang} countries={countries}>
      <Layout headerVariant="overlay">
        {query.account_deleted === "1" && <div role="status" className="mx-auto mt-6 max-w-3xl rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-center font-semibold text-emerald-800">Your account has been deleted.</div>}
        {activeSections
          .filter(
            (section) =>
              section.type !== "listings_claimed" &&
              section.type !== "listings_premium" &&
              // Popular Categories and the full country-card Top Cities
              // section are supplied by the homepage composition below.
              // Do not render the compact legacy category-grid replacement.
              section.type !== "category_grid",
          )
          .map((section, index) => (
          <div key={section.id}>
            <SectionRenderer
              section={section.type === "listings_mixed"
                ? { ...section, settings: { ...section.settings, homepageFreeOnly: true } }
                : section}
              lang={lang}
            />
            {(index === 0 || (index + 1) % 3 === 0) && (
              <div className="py-8">
                <div className="mx-auto max-w-4xl px-4">
                  <AdPlaceholder variant="banner" />
                </div>
              </div>
            )}
          </div>
        ))}
        <div className="py-8">
          <div className="mx-auto max-w-4xl px-4">
            <AdPlaceholder variant="banner" />
          </div>
        </div>
      </Layout>
    </HomepageCountries>
  );
}
