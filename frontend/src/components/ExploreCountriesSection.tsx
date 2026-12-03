import Link from "@/components/NavigationLink";
import { fetchPublicCountries } from "@/lib/geographic-index";
import { getTranslations } from "@/i18n/translations";
import { localizedPath } from "@/lib/localized-routes";
import CountryCard from "@/components/CountryCard";
import EuropeanMarketsExplorer from "@/components/EuropeanMarketsExplorer";
import { countryDiscoveryCopy, groupCountriesForDiscovery } from "@/lib/country-discovery-sections";

export default async function ExploreCountriesSection({ lang }: { lang: string }) {
  const countries = await fetchPublicCountries(lang).catch(() => []);
  if (!countries.length) return null;
  const t = getTranslations(lang);
  const { europeanGroups, internationalCountries } = groupCountriesForDiscovery(countries);
  const discoveryCopy = countryDiscoveryCopy(lang);
  return (
    <>
      <section className="border-y border-slate-200 bg-white py-12 sm:py-14" aria-labelledby="homepage-countries-heading">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-700">ListAcrossEU</p><h2 id="homepage-countries-heading" className="mt-2 text-3xl font-black tracking-tight text-slate-950">{discoveryCopy.europeTitle}</h2><p className="mt-2 max-w-2xl text-slate-600">{t.directory.countries.exploreSubtitle}</p></div>
            <Link href={localizedPath(lang, "countries")} className="text-sm font-bold text-blue-700 hover:underline">{t.pages.countriesTitle} →</Link>
          </div>
          <div className="mt-7">
            <EuropeanMarketsExplorer
              groups={europeanGroups}
              regionLabels={discoveryCopy.regions}
              allRegionsLabel={discoveryCopy.allRegions}
              regionSelectorTitle={discoveryCopy.regionSelectorTitle}
              regionScopeNote={discoveryCopy.regionScopeNote}
              countryLabel={discoveryCopy.country}
              countriesLabel={discoveryCopy.countries}
              noCountriesLabel={discoveryCopy.noCountries}
              lang={lang}
            />
          </div>
        </div>
      </section>
      {internationalCountries.length > 0 && <section className="border-b border-slate-200 bg-slate-50 py-12 sm:py-14" aria-labelledby="homepage-international-heading">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-700">ListAcrossEU</p><h2 id="homepage-international-heading" className="mt-2 text-3xl font-black tracking-tight text-slate-950">{discoveryCopy.internationalTitle}</h2><p className="mt-2 max-w-2xl text-slate-600">{discoveryCopy.internationalDescription}</p></div>
            <Link href={localizedPath(lang, "countries")} className="text-sm font-bold text-blue-700 hover:underline">{t.pages.countriesTitle} →</Link>
          </div>
          <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {internationalCountries.map((country) => <CountryCard key={country.id} country={country} lang={lang} />)}
          </div>
        </div>
      </section>}
    </>
  );
}
