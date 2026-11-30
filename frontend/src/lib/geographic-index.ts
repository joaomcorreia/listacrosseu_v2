import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import { discardFetchResponseBody } from "@/lib/discard-fetch-response-body";

export type GeographicCountry = {
  id: number;
  name: string;
  slug: string;
  code?: string;
  localized_name?: string;
  localized_slug?: string;
  business_count: number;
  image_url?: string | null;
  city_count: number;
  major_cities?: Array<{ id: number; name: string; slug: string; localized_name?: string; localized_slug?: string; population?: number | null }>;
  industries?: Array<{ label: string; categorySlug?: string; parentCategorySlug?: string }>;
};

export type GeographicCity = {
  id: number;
  name: string;
  slug: string;
  localized_name?: string;
  localized_slug?: string;
  business_count: number;
  country: GeographicCountry;
};

export type GeographicTown = {
  id: number;
  name: string;
  slug: string;
  business_count: number;
  city: GeographicCity;
};

async function fetchIndex<T>(path: string, liveCounts = false): Promise<T[]> {
  const response = await fetch(`${INTERNAL_BACKEND_URL}${path}`, liveCounts
    ? { cache: "no-store" }
    : { next: { revalidate: 900 } });
  if (!response.ok) { await discardFetchResponseBody(response); throw new Error(`Geographic index request failed: ${response.status}`); }
  return response.json() as Promise<T[]>;
}

export function fetchPublicCountries(lang: string) {
  // Imports can bypass model signals; read committed counts on each render.
  return fetchIndex<GeographicCountry>(`/api/listings/countries/stats/?lang=${encodeURIComponent(lang)}`, true);
}

export function fetchPublicCities(lang: string) {
  return fetchIndex<GeographicCity>(`/api/listings/cities/?lang=${encodeURIComponent(lang)}`);
}

export function fetchPublicTowns(lang: string) {
  return fetchIndex<GeographicTown>(`/api/listings/towns/?lang=${encodeURIComponent(lang)}`);
}
