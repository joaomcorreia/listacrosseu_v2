import Link from "next/link";
import { getTranslations } from "@/i18n/translations";
import { localizedCityPath, localizedTownPath } from "@/lib/localized-routes";
import type { GeographicCity, GeographicCountry, GeographicTown } from "@/lib/geographic-index";
import CountryCard from "@/components/CountryCard";

type Props = {
  lang: string;
  kind: "countries" | "cities" | "locations";
  countries?: GeographicCountry[];
  cities?: GeographicCity[];
  towns?: GeographicTown[];
};

function Count({ value, label }: { value: number; label: string }) {
  return <p className="mt-3 text-sm text-slate-600">{value.toLocaleString()} {label}</p>;
}

export default function GeographicIndexPage({ lang, kind, countries = [], cities = [], towns = [] }: Props) {
  const t = getTranslations(lang);
  const labels = {
    countries: { title: t.pages.countriesTitle, intro: t.directory.countries.exploreSubtitle, count: "businesses" },
    cities: { title: t.pages.citiesTitle, intro: t.directory.cities.citiesWithBusinesses, count: "businesses" },
    locations: { title: t.directory.locations.townsTitle, intro: t.directory.locations.selectCountrySubtitle, count: "businesses" },
  }[kind];

  return (
    <section className="bg-slate-50 py-14 sm:py-16">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-blue-700">ListAcrossEU</p>
        <h2 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{labels.title}</h2>
        <p className="mt-3 max-w-2xl text-slate-600">{labels.intro}</p>

        {kind === "countries" && (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {countries.map((country) => <CountryCard key={country.id} country={country} lang={lang} />)}
          </div>
        )}

        {kind === "cities" && (
          <div className="mt-8 space-y-8">
            {Object.entries(cities.reduce<Record<string, GeographicCity[]>>((groups, city) => {
              const key = String(city.country.id);
              groups[key] = groups[key] || [];
              groups[key].push(city);
              return groups;
            }, {})).map(([countryId, countryCities]) => {
              const country = countryCities[0].country;
              return (
                <section key={countryId} aria-labelledby={`city-country-${countryId}`}>
                  <h3 id={`city-country-${countryId}`} className="text-xl font-bold text-slate-900">{country.localized_name || country.name}</h3>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {countryCities.map((city) => (
                      <Link key={city.id} href={localizedCityPath(lang, country.localized_slug || country.slug, city.localized_slug || city.slug)} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-300 hover:shadow-md">
                        <h4 className="font-semibold text-slate-950">{city.localized_name || city.name}</h4>
                        <Count value={city.business_count} label={labels.count} />
                      </Link>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {kind === "locations" && (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {towns.map((town) => {
              const country = town.city.country;
              return (
                <Link key={town.id} href={localizedTownPath(lang, town.slug)} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-300 hover:shadow-md">
                  <h3 className="font-semibold text-slate-950">{town.name}</h3>
                  <p className="mt-1 text-sm text-slate-600">{town.city.localized_name || town.city.name}, {country.localized_name || country.name}</p>
                  <Count value={town.business_count} label={labels.count} />
                </Link>
              );
            })}
          </div>
        )}

        {((kind === "countries" && !countries.length) || (kind === "cities" && !cities.length) || (kind === "locations" && !towns.length)) && (
          <p className="mt-8 rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-600">{t.directory.countries.noCountriesBody}</p>
        )}
      </div>
    </section>
  );
}
