import { debugLog } from "@/lib/debug";
import { PUBLIC_API_BASE_URL } from "@/lib/env.public";
import { isPublicCategory } from "@/lib/public-categories";

/**
 * API client for listings/business directory endpoints
 * Connects to Django REST Framework backend
 */

const API_BASE_URL = typeof window === "undefined" ? (process.env.BACKEND_URL || PUBLIC_API_BASE_URL) : PUBLIC_API_BASE_URL;

debugLog("API base URL:", API_BASE_URL);

// Type definitions matching Django serializers
export interface Country {
  id: number;
  name: string;
  slug: string;
  code?: string;
  default_name?: string;
  localized_name?: string;
  localized_slug?: string;
  image_url?: string | null;
}

export interface CountryWithStats extends Country {
  business_count: number;
  city_count: number;
}

export interface City {
  id: number;
  name: string;
  default_name?: string;
  localized_name?: string;
  slug: string;
  localized_slug?: string;
  country: Country;
  business_count?: number;
}

export interface Town {
  id: number;
  name: string;
  slug: string;
  city: City;
  business_count?: number;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  is_public?: boolean;
  visibility_mode?: string;
  directory_link_eligible?: boolean;
  business_count?: number;
  default_name?: string;
  localized_name?: string;
  localized_slug?: string;
  parent_id?: number | null;
  parent_slug?: string | null;
  parent_localized_slug?: string | null;
  aliases?: string[];
  icon_url?: string | null;
  card_image_url?: string | null;
  card_appearance?: {
    mode?: "solid" | "gradient" | "image";
    background_color?: string;
    gradient_color?: string;
    overlay_color?: string;
    overlay_opacity?: number;
    text_color?: string;
    border_color?: string;
    border_width?: number;
  };
}

export interface CountryDiscoveryResult {
  country: Country;
  cities: (City & { business_count: number })[];
  categories: Category[];
  claimed_businesses: Business[];
  ordinary_businesses: Business[];
  canonical_path: string;
}

export type BusinessCardData = Pick<Business, 'id' | 'name' | 'slug' | 'tier'> & Partial<Business> & {
  card_appearance?: Record<string, Required<import('@/lib/micrositeAppearance').PublishedMicrositeAppearance>>;
};

export interface HomepageClaimedGroup {
  country: Country;
  count: number;
  businesses: BusinessCardData[];
}

export interface HomepageClaimedResult {
  groups: HomepageClaimedGroup[];
}

export interface Business {
  id: number;
  name: string;
  slug: string;
  public_slug?: string;
  tier: 'free' | 'claimed' | 'premium';
  is_published?: boolean;
  claimed_listing_published?: boolean;
  claimed_published_at?: string;
  visibility_scope?: 'country' | 'eu';
  visibility_country?: string;
  country: Country;
  city: City;
  town?: Town | null;  // Optional town/shopping center location
  category: Category | null;
  additional_categories?: Category[];
  country_slug: string;
  city_slug: string;
  town_slug?: string | null;
  category_slug: string | null;
  address: string;
  address_line1?: string;
  postal_code?: string;
  latitude: number | null;
  longitude: number | null;
  website: string;
  phone: string;
  description: string;
  section_1_title?: string;
  description_2?: string;
  section_2_title?: string;
  description_3?: string;
  section_3_title?: string;
  keywords?: unknown;  // Public API normalizes this, but legacy responses may not.
  logo_url?: string;    // Optional logo URL
  image_url?: string;   // Optional image URL
  accent_color?: string;
  background_image?: string;
  overlay_color?: string;
  overlay_opacity?: number;
  card_background_color?: string;
  card_text_color?: string;
  card_secondary_text_color?: string;
  contact_email?: string;
  whatsapp_number?: string;
  microsite_backgrounds?: Record<string, string>;
  microsite_appearance?: Record<string, {
    background_image?: string;
    background_color?: string;
    overlay_color?: string;
    overlay_opacity?: number;
    link_color?: string;
    link_hover_color?: string;
  }>;
  is_micro: boolean;
  employee_count: number | null;
  source: string;
  external_id: string;
}

export interface BusinessSearchResult {
  total: number;
  limit: number;
  offset: number;
  results: Business[];
  fallback?: boolean;
  fallback_message?: string;
  detected_location?: string;
  normalized_query?: string;
  canonical_location?: { country_id: number; category_id: number; path: string };
  country_context?: { id: number; slug: string };
}

export interface CountryCategoryCityGroup {
  city: City;
  total: number;
  claimed_count: number;
  claimed_results: Business[];
  ordinary_results: Business[];
  canonical_path: string;
}

export interface CountryCategoryCityGroupsResult {
  country: Country;
  category: Category;
  total: number;
  cities: CountryCategoryCityGroup[];
}

export interface SearchFilters {
  lang?: string;
  q?: string;
  location?: string;
  country?: string;
  city?: string;
  town?: string;
  category?: string;
  category_any?: string[];
  include_children?: boolean;
  claimed_newest?: boolean;
  is_micro?: boolean;
  tier?: string;
  claimable_only?: boolean;
  exclude_ids?: number[];
  limit?: number;
  offset?: number;
}

// API functions
export async function fetchBusinesses(filters: SearchFilters = {}): Promise<BusinessSearchResult> {
  const params = new URLSearchParams();
  if (filters.lang) params.append('lang', filters.lang);
  
  if (filters.q) params.append('q', filters.q);
  if (filters.location) params.append('location', filters.location);
  if (filters.country) params.append('country', filters.country);
  if (filters.city) params.append('city', filters.city);
  if (filters.town) params.append('town', filters.town);
  if (filters.category) params.append('category', filters.category);
  if (filters.category_any?.length) params.append('category_any', filters.category_any.slice(0, 12).join(','));
  if (filters.include_children) params.append('include_children', '1');
  if (filters.claimed_newest) params.append('claimed_newest', '1');
  if (filters.tier) params.append('tier', filters.tier);
  if (filters.claimable_only) params.append('claimable_only', '1');
  filters.exclude_ids?.forEach((id) => params.append('exclude_ids', String(id)));
  if (filters.is_micro !== undefined) params.append('is_micro', filters.is_micro.toString());
  if (filters.limit) params.append('limit', filters.limit.toString());
  if (filters.offset) params.append('offset', filters.offset.toString());

  // Use Next.js API route instead of calling Django directly
  const url = `/api/listings/search?${params.toString()}`;
  if (process.env.NODE_ENV === "development") {
    debugLog("fetchBusinesses URL:", url);
  }
  
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`API Error: ${response.status} - ${response.statusText} (${url})`);
  }

  return response.json();
}

export async function fetchCountryCategoryCityGroups(
  country: string,
  category: string,
  lang: string,
): Promise<CountryCategoryCityGroupsResult> {
  const params = new URLSearchParams({ country, category, lang, preview_limit: "6" });
  const response = await fetch(`/api/listings/country-category-groups/?${params.toString()}`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`API Error: ${response.status} - ${response.statusText}`);
  return response.json();
}

export async function fetchCountryDiscovery(country: string, lang: string): Promise<CountryDiscoveryResult> {
  const params = new URLSearchParams({ country, lang });
  const response = await fetch(`/api/listings/country-discovery/?${params.toString()}`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`API Error: ${response.status} - ${response.statusText}`);
  return response.json();
}

export async function fetchHomepageClaimedBusinesses(lang: string): Promise<HomepageClaimedResult> {
  const params = new URLSearchParams({ lang });
  const response = await fetch(`${API_BASE_URL}/api/listings/businesses/homepage-claimed/?${params.toString()}`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`API Error: ${response.status} - ${response.statusText}`);
  return response.json();
}

export async function fetchLatestPublishedMicrosites(lang: string, limit = 8): Promise<{ results: Business[] }> {
  const params = new URLSearchParams({ lang, limit: String(limit) });
  const response = await fetch(`${API_BASE_URL}/api/listings/businesses/latest-microsites/?${params.toString()}`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`API Error: ${response.status} - ${response.statusText}`);
  return response.json();
}

export async function fetchAllBusinesses(): Promise<Business[]> {
  const url = `${API_BASE_URL}/api/listings/businesses/`;
  
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`API Error: ${response.status} - ${response.statusText}`);
  }

  return response.json();
}

export async function fetchBusinessBySlug(slug: string): Promise<Business> {
  const url = `${API_BASE_URL}/api/listings/businesses/${slug}/`;
  
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`API Error: ${response.status} - ${response.statusText}`);
  }

  return response.json();
}

export async function fetchCountries(lang?: string): Promise<Country[]> {
  const url = `/api/listings/countries/${lang ? `?lang=${encodeURIComponent(lang)}` : ''}`;
  
  if (process.env.NODE_ENV === 'development') {
    debugLog("🔥 fetchCountries URL:", url);
  }
  
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (process.env.NODE_ENV === 'development') {
      debugLog("🔥 fetchCountries response:", response.status, response.statusText);
    }

    if (!response.ok) {
      throw new Error(`API Error: ${response.status} - ${response.statusText}`);
    }

    const data = await response.json();
    if (process.env.NODE_ENV === 'development') {
      debugLog("🔥 fetchCountries data:", data.length, "countries");
    }
    return data;
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error("🔥 fetchCountries error:", error);
    }
    throw error;
  }
}

export async function fetchCountriesWithStats(lang?: string): Promise<CountryWithStats[]> {
  const url = `/api/listings/countries/stats/${lang ? `?lang=${encodeURIComponent(lang)}` : ''}`;
  
  if (process.env.NODE_ENV === 'development') {
    debugLog("🔥 fetchCountriesWithStats URL:", url);
  }
  
  try {
    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (process.env.NODE_ENV === 'development') {
      debugLog("🔥 fetchCountriesWithStats response:", response.status, response.statusText);
    }

    if (!response.ok) {
      throw new Error(`API Error: ${response.status} - ${response.statusText}`);
    }

    const data = await response.json();
    if (process.env.NODE_ENV === 'development') {
      debugLog("🔥 fetchCountriesWithStats data:", data.length, "countries with stats");
    }
    return data;
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      debugLog("fetchCountriesWithStats failed:", error);
    }
    throw error;
  }
}

export async function fetchCities(countryParam?: string, lang?: string): Promise<City[]> {
  const params = new URLSearchParams();
  if (countryParam) params.append('country', countryParam);
  if (lang) params.append('lang', lang);
  
  const url = `/api/listings/cities/?${params.toString()}`;
  
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`API Error: ${response.status} - ${response.statusText}`);
  }

  return response.json();
}

export async function fetchCategories(lang?: string): Promise<Category[]> {
  const url = `/api/listings/categories/${lang ? `?lang=${encodeURIComponent(lang)}` : ''}`;
  
  if (process.env.NODE_ENV === 'development') {
    debugLog("fetchCategories URL:", url);
  }
  
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`API Error: ${response.status} - ${response.statusText}`);
  }

  const categories = await response.json() as Category[];
  return categories.filter(isPublicCategory);
}

export async function fetchCategoriesByLocation(
  countrySlug?: string,
  citySlug?: string,
  lang?: string,
  townSlug?: string,
): Promise<Category[]> {
  const params = new URLSearchParams();
  
  if (countrySlug) params.append('country', countrySlug);
  if (citySlug) params.append('city', citySlug);
  if (townSlug) params.append('town', townSlug);
  if (lang) params.append('lang', lang);

  const url = `/api/listings/categories/?${params.toString()}`;
  
  if (process.env.NODE_ENV === 'development') {
    debugLog("fetchCategoriesByLocation URL:", url);
  }
  
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`API Error: ${response.status} - ${response.statusText}`);
  }

  const categories = await response.json() as Category[];
  return categories.filter(isPublicCategory);
}

// Helper function to get businesses for a specific location
export async function fetchBusinessesByLocation(
  countrySlug?: string,
  citySlug?: string,
  options: Omit<SearchFilters, 'country' | 'city'> = {}
): Promise<BusinessSearchResult> {
  return fetchBusinesses({
    ...options,
    country: countrySlug,
    city: citySlug,
  });
}

// Helper function to get businesses for a specific category
export async function fetchBusinessesByCategory(
  categorySlug: string,
  options: Omit<SearchFilters, 'category'> = {}
): Promise<BusinessSearchResult> {
  return fetchBusinesses({
    ...options,
    category: categorySlug,
  });
}

// New API functions for towns and debug endpoints

export async function fetchTowns(countryParam?: string, cityParam?: string, lang?: string): Promise<Town[]> {
  const params = new URLSearchParams();
  if (countryParam) params.append('country', countryParam);
  if (cityParam) params.append('city', cityParam);
  if (lang) params.append('lang', lang);
  
  const url = `${API_BASE_URL}/api/listings/towns/?${params.toString()}`;
  
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`API Error: ${response.status} - ${response.statusText}`);
  }

  return response.json();
}

export interface DebugInfo {
  count: number;
  sample_data: Business[];
  debug_info: {
    total_listings: number;
    total_countries: number;
    total_cities: number;
    total_categories: number;
  };
}

export async function fetchDebugListingsSample(): Promise<DebugInfo> {
  const url = `${API_BASE_URL}/api/listings/debug/listings-sample/`;
  
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`API Error: ${response.status} - ${response.statusText}`);
  }

  return response.json();
}

// New functions for business listing sections

/**
 * Fetch businesses by tier for tier-specific sections
 */
export async function fetchBusinessesByTier(tier: string, limit: number = 6): Promise<Business[]> {
  const params = new URLSearchParams();
  params.append('tier', tier);
  params.append('limit', limit.toString());
  
  // Use featured endpoint to honor tier + limit consistently.
  const url = `${API_BASE_URL}/api/listings/businesses/featured/?${params.toString()}`;
  
  if (process.env.NODE_ENV === 'development') {
    debugLog("fetchBusinessesByTier URL:", url);
  }
  
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`API Error: ${response.status} - ${response.statusText}`);
    }

    const data = await response.json();
    
    // Handle different response structures - DRF usually returns { results: [...] }
    return Array.isArray(data) ? data : (data.results || []);
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error("fetchBusinessesByTier error:", error);
    }
    throw error;
  }
}

/**
 * Fetch manually picked businesses for a specific section
 */
export async function fetchSectionBusinessPicks(sectionId: number): Promise<Business[]> {
  const url = `${API_BASE_URL}/api/sections/${sectionId}/business-picks/`;
  
  if (process.env.NODE_ENV === 'development') {
    debugLog("fetchSectionBusinessPicks URL:", url);
  }
  
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`API Error: ${response.status} - ${response.statusText}`);
    }

    const data = await response.json();
    
    // Handle different response structures
    return Array.isArray(data) ? data : (data.results || data || []);
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error("fetchSectionBusinessPicks error:", error);
    }
    throw error;
  }
}

/**
 * Generic function to fetch businesses with proper error handling
 */
export async function fetchBusinessesWithFallback(options: {
  tier?: string;
  limit?: number;
  includeTiers?: string[];
}): Promise<Business[]> {
  const { tier, limit = 24, includeTiers } = options;
  
  try {
    if (tier) {
      // Fetch by specific tier
      return await fetchBusinessesByTier(tier, limit);
    } else {
      // Fetch all businesses and filter by includeTiers if specified
      const params = new URLSearchParams();
      params.append('limit', limit.toString());
      
      const url = `${API_BASE_URL}/api/listings/businesses/?${params.toString()}`;
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`API Error: ${response.status} - ${response.statusText}`);
      }

      const data = await response.json();
      let businesses = Array.isArray(data) ? data : (data.results || []);
      
      // Filter by includeTiers if specified
      if (includeTiers && includeTiers.length > 0 && includeTiers.length < 3) {
        businesses = businesses.filter((business: Business) => 
          includeTiers.includes(business.tier || 'free')
        );
      }
      
      return businesses;
    }
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error("fetchBusinessesWithFallback error:", error);
    }
    // Return empty array instead of throwing to prevent page crashes
    return [];
  }
}



