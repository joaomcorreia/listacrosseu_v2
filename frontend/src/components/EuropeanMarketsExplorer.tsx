"use client";

import { useMemo, useState } from "react";
import CountryCard from "@/components/CountryCard";
import type { GeographicCountry } from "@/lib/geographic-index";
import type { EuCountryRegion } from "@/lib/country-discovery-sections";
import { useDirectoryCardLayouts } from "@/lib/use-directory-card-layouts";
import { responsiveCardGridStyle } from "@/lib/directory-card-layout";

type RegionGroup = { region: EuCountryRegion; countries: GeographicCountry[] };
type RegionFilter = "all" | EuCountryRegion;

export default function EuropeanMarketsExplorer({
  groups,
  regionLabels,
  allRegionsLabel,
  regionSelectorTitle,
  regionScopeNote,
  countryLabel,
  countriesLabel,
  noCountriesLabel,
  lang,
}: {
  groups: RegionGroup[];
  regionLabels: Record<EuCountryRegion, string>;
  allRegionsLabel: string;
  regionSelectorTitle: string;
  regionScopeNote: string;
  countryLabel: string;
  countriesLabel: string;
  noCountriesLabel: string;
  lang: string;
}) {
  const layout = useDirectoryCardLayouts().european_markets;
  const [selectedRegion, setSelectedRegion] = useState<RegionFilter>("all");
  const countries = useMemo(() => groups.flatMap((group) => group.countries), [groups]);
  const visibleCountries = selectedRegion === "all"
    ? countries
    : groups.find((group) => group.region === selectedRegion)?.countries || [];
  const filters: { key: RegionFilter; label: string; count: number }[] = [
    { key: "all", label: allRegionsLabel, count: countries.length },
    ...groups.map((group) => ({ key: group.region, label: regionLabels[group.region], count: group.countries.length })),
  ];

  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-bold text-slate-900">{regionSelectorTitle}</h3>
        <span className="text-sm text-slate-600">
          {visibleCountries.length} {visibleCountries.length === 1 ? countryLabel : countriesLabel}
        </span>
      </div>
      <div role="group" aria-label={regionSelectorTitle} className="mt-3 -mx-4 overflow-x-auto px-4 pb-2 sm:-mx-5 sm:px-5">
        <div className="flex w-max min-w-full gap-2">
          {filters.map((filter) => {
            const selected = selectedRegion === filter.key;
            return (
              <button
                key={filter.key}
                type="button"
                data-eu-region={filter.key}
                aria-pressed={selected}
                onClick={() => setSelectedRegion(filter.key)}
                className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${selected ? "border-blue-700 bg-blue-50 text-blue-900" : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50"}`}
              >
                <span>{filter.label}</span>
                <span className={`text-xs ${selected ? "text-blue-800" : "text-slate-500"}`}>{filter.count}</span>
              </button>
            );
          })}
        </div>
      </div>
      <p className="mt-2 text-xs leading-5 text-slate-500">{regionScopeNote}</p>
      {visibleCountries.length > 0 ? (
        <div className="mt-5 grid auto-rows-fr items-stretch" style={responsiveCardGridStyle(layout)}>
          {visibleCountries.map((country) => <CountryCard key={country.id} country={country} lang={lang} layout={layout} className="h-full" />)}
        </div>
      ) : (
        <p className="mt-5 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-600">{noCountriesLabel}</p>
      )}
    </div>
  );
}
