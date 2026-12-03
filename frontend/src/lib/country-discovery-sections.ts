import type { GeographicCountry } from "@/lib/geographic-index";

export const EU_COUNTRY_REGIONS = [
  "Western Europe",
  "Northern Europe",
  "Southern Europe",
  "Central Europe",
  "Southeastern Europe",
  "Eastern Europe",
] as const;

export type EuCountryRegion = (typeof EU_COUNTRY_REGIONS)[number];

const COPY: Record<string, {
  europeTitle: string;
  regionSelectorTitle: string;
  regionScopeNote: string;
  allRegions: string;
  regions: Record<EuCountryRegion, string>;
  internationalTitle: string;
  internationalDescription: string;
  noCountries: string;
  country: string;
  countries: string;
}> = {
  en: {
    europeTitle: "Explore European Markets",
    regionSelectorTitle: "EU regions",
    regionScopeNote: "European Union member states with published business listings.",
    allRegions: "All",
    regions: { "Western Europe": "Western Europe", "Northern Europe": "Northern Europe", "Southern Europe": "Southern Europe", "Central Europe": "Central Europe", "Southeastern Europe": "Southeastern Europe", "Eastern Europe": "Eastern Europe" },
    internationalTitle: "Explore International Markets",
    internationalDescription: "Discover businesses in countries outside the European Union.",
    noCountries: "No countries with published listings are available in this region yet.",
    country: "country",
    countries: "countries",
  },
  pt: {
    europeTitle: "Explore os mercados europeus",
    regionSelectorTitle: "Regiões da UE",
    regionScopeNote: "Estados-Membros da União Europeia com anúncios de empresas publicados.",
    allRegions: "Todos",
    regions: { "Western Europe": "Europa Ocidental", "Northern Europe": "Europa do Norte", "Southern Europe": "Europa do Sul", "Central Europe": "Europa Central", "Southeastern Europe": "Europa do Sudeste", "Eastern Europe": "Europa de Leste" },
    internationalTitle: "Explore os mercados internacionais",
    internationalDescription: "Descubra empresas em países fora da União Europeia.",
    noCountries: "Ainda não há países com anúncios publicados disponíveis nesta região.",
    country: "país",
    countries: "países",
  },
  nl: {
    europeTitle: "Ontdek Europese markten",
    regionSelectorTitle: "EU-regio’s",
    regionScopeNote: "Lidstaten van de Europese Unie met gepubliceerde bedrijfsvermeldingen.",
    allRegions: "Alle",
    regions: { "Western Europe": "West-Europa", "Northern Europe": "Noord-Europa", "Southern Europe": "Zuid-Europa", "Central Europe": "Centraal-Europa", "Southeastern Europe": "Zuidoost-Europa", "Eastern Europe": "Oost-Europa" },
    internationalTitle: "Ontdek internationale markten",
    internationalDescription: "Ontdek bedrijven in landen buiten de Europese Unie.",
    noCountries: "Er zijn nog geen landen met gepubliceerde vermeldingen in deze regio.",
    country: "land",
    countries: "landen",
  },
  fr: {
    europeTitle: "Explorer les marchés européens",
    regionSelectorTitle: "Régions de l’UE",
    regionScopeNote: "États membres de l’Union européenne avec des fiches d’entreprise publiées.",
    allRegions: "Tout",
    regions: { "Western Europe": "Europe de l’Ouest", "Northern Europe": "Europe du Nord", "Southern Europe": "Europe du Sud", "Central Europe": "Europe centrale", "Southeastern Europe": "Europe du Sud-Est", "Eastern Europe": "Europe de l’Est" },
    internationalTitle: "Explorer les marchés internationaux",
    internationalDescription: "Découvrez des entreprises dans les pays hors de l’Union européenne.",
    noCountries: "Aucun pays avec des fiches publiées n’est encore disponible dans cette région.",
    country: "pays",
    countries: "pays",
  },
  de: {
    europeTitle: "Europäische Märkte entdecken",
    regionSelectorTitle: "EU-Regionen",
    regionScopeNote: "Mitgliedstaaten der Europäischen Union mit veröffentlichten Unternehmenseinträgen.",
    allRegions: "Alle",
    regions: { "Western Europe": "Westeuropa", "Northern Europe": "Nordeuropa", "Southern Europe": "Südeuropa", "Central Europe": "Mitteleuropa", "Southeastern Europe": "Südosteuropa", "Eastern Europe": "Osteuropa" },
    internationalTitle: "Internationale Märkte entdecken",
    internationalDescription: "Entdecken Sie Unternehmen in Ländern außerhalb der Europäischen Union.",
    noCountries: "In dieser Region sind noch keine Länder mit veröffentlichten Einträgen verfügbar.",
    country: "Land",
    countries: "Länder",
  },
  es: {
    europeTitle: "Explora los mercados europeos",
    regionSelectorTitle: "Regiones de la UE",
    regionScopeNote: "Estados miembros de la Unión Europea con anuncios de empresas publicados.",
    allRegions: "Todos",
    regions: { "Western Europe": "Europa Occidental", "Northern Europe": "Europa del Norte", "Southern Europe": "Europa del Sur", "Central Europe": "Europa Central", "Southeastern Europe": "Europa Sudoriental", "Eastern Europe": "Europa Oriental" },
    internationalTitle: "Explora los mercados internacionales",
    internationalDescription: "Descubre empresas en países fuera de la Unión Europea.",
    noCountries: "Todavía no hay países con anuncios publicados disponibles en esta región.",
    country: "país",
    countries: "países",
  },
};

export function countryDiscoveryCopy(lang: string) {
  return COPY[lang] || COPY.en;
}

// Assign every current EU member state to one regional selector. Countries not
// in this map stay outside the EU selector and are shown in International.
const EU_COUNTRY_REGIONS_BY_CODE: Record<string, EuCountryRegion> = {
  at: "Central Europe",
  be: "Western Europe",
  bg: "Southeastern Europe",
  hr: "Southeastern Europe",
  cy: "Southern Europe",
  cz: "Central Europe",
  dk: "Northern Europe",
  ee: "Eastern Europe",
  fi: "Northern Europe",
  fr: "Western Europe",
  de: "Central Europe",
  gr: "Southern Europe",
  hu: "Central Europe",
  ie: "Western Europe",
  it: "Southern Europe",
  lv: "Eastern Europe",
  lt: "Eastern Europe",
  lu: "Western Europe",
  mt: "Southern Europe",
  nl: "Western Europe",
  pl: "Central Europe",
  pt: "Southern Europe",
  ro: "Southeastern Europe",
  sk: "Central Europe",
  si: "Southeastern Europe",
  es: "Southern Europe",
  se: "Northern Europe",
};

export function groupCountriesForDiscovery(countries: GeographicCountry[]) {
  const groups = new Map<EuCountryRegion, GeographicCountry[]>(
    EU_COUNTRY_REGIONS.map((region) => [region, []]),
  );
  const internationalCountries: GeographicCountry[] = [];

  for (const country of countries) {
    const region = EU_COUNTRY_REGIONS_BY_CODE[(country.code || "").trim().toLowerCase()];
    if (region) groups.get(region)?.push(country);
    else internationalCountries.push(country);
  }

  return {
    europeanGroups: EU_COUNTRY_REGIONS.map((region) => ({
      region,
      countries: groups.get(region) || [],
    })),
    internationalCountries,
  };
}
