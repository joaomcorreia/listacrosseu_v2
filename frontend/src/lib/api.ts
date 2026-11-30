import { debugWarn } from "@/lib/debug";
import { PUBLIC_API_BASE_URL } from "@/lib/env.public";
import { isPublicCategory } from "@/lib/public-categories";
import { discardFetchResponseBody } from "@/lib/discard-fetch-response-body";

export const API_BASE_URL = typeof window === "undefined" ? (process.env.BACKEND_URL || PUBLIC_API_BASE_URL) : PUBLIC_API_BASE_URL;

export type HeroEffectSettings = {
  enabled: boolean;
  opacity: number;
  intensity: "low" | "medium" | "high";
  updated_at: string;
};

export type BusinessCategory = {
  id: number;
  name: string;
  slug: string;
  localized_name?: string;
  localized_slug?: string;
  is_public?: boolean;
  visibility_mode?: string;
  directory_link_eligible?: boolean;
};

export type BusinessLocation = {
  id: number;
  name: string;
  slug: string;
  localized_name?: string;
  localized_slug?: string;
};

export type Business = {
  id: number;
  name: string;
  slug: string;
  country: BusinessLocation;
  city: BusinessLocation | null;
  category: BusinessCategory | null;
  country_slug: string | null;
  city_slug: string | null;
  category_slug: string | null;
  address: string;
  latitude: number | null;
  longitude: number | null;
  website: string;
  phone: string;
  description: string;
  is_micro: boolean;
  employee_count: number | null;
  source: string;
  external_id: string;
};

export type BusinessDetail = {
  id: number;
  name: string;
  slug: string;
  public_slug?: string;
  tier: "free" | "claimed" | "premium";
  claimed_listing_published?: boolean;
  site_languages?: { primary: string; enabled: string[]; ready: string[]; legacy_language_unknown?: boolean };
  localized_paths?: Record<string, string>;
  country: BusinessLocation;
  city: BusinessLocation | null;
  town: BusinessLocation | null;
  category: BusinessCategory | null;
  country_slug: string | null;
  city_slug: string | null;
  category_slug: string | null;
  canonical_path: string;
  address: string;
  address_line1: string;
  postal_code: string;
  latitude: number | null;
  longitude: number | null;
  website: string;
  phone: string;
  description: string;
  products?: Array<{ id?: string; name?: string; description?: string }>;
  microsite_services?: Array<{ id?: string; name?: string; description?: string }>;
  section_1_title?: string;
  description_2?: string;
  section_2_title?: string;
  description_3?: string;
  section_3_title?: string;
  keywords: string[];
  logo_url: string;
  accent_color?: string;
  business_type?: string;
  region?: string;
  contact_email?: string;
  whatsapp_number?: string;
  languages?: string[];
  background_image?: string;
  overlay_color?: string;
  overlay_opacity?: number;
  visibility?: Record<string, boolean>;
  image_url: string;
  premium_content: string;
  premium_images: string[];
  premium_sidebar: {
    sidebar_highlight?: string;
    services?: string[];
    contact_phone?: string;
    contact_email?: string;
  };
  is_micro: boolean;
  employee_count: number | null;
  source: string;
  external_id: string;
};

export type SearchResponse = {
  total: number;
  limit: number;
  offset: number;
  results: Business[];
};

export async function searchBusinesses(params: {
  q?: string;
  country?: string;
  city?: string;
  category?: string;
  is_micro?: boolean;
  limit?: number;
  offset?: number;
  lang?: string;
}): Promise<SearchResponse> {
  const searchParams = new URLSearchParams();

  if (params.q) searchParams.set("q", params.q);
  if (params.country) searchParams.set("country", params.country);
  if (params.city) searchParams.set("city", params.city);
  if (params.category) searchParams.set("category", params.category);
  if (params.is_micro) searchParams.set("is_micro", "true");
  if (params.limit) searchParams.set("limit", String(params.limit));
  if (typeof params.offset === "number")
    searchParams.set("offset", String(params.offset));
  if (params.lang) searchParams.set("lang", params.lang);

  const res = await fetch(
    `${API_BASE_URL}/api/listings/businesses/search/?${searchParams.toString()}`
  );

  if (!res.ok) {
    throw new Error(`Search request failed with status ${res.status}`);
  }

  const data = (await res.json()) as SearchResponse;
  return data;
}

export async function fetchCountries() {
  const res = await fetch(`${API_BASE_URL}/api/listings/countries/`);
  if (!res.ok) throw new Error("Failed to fetch countries");
  const categories = (await res.json()) as { id: number; name: string; slug: string }[];
  return categories.filter(isPublicCategory);
}

export async function fetchCategories() {
  const res = await fetch(`${API_BASE_URL}/api/listings/categories/`);
  if (!res.ok) throw new Error("Failed to fetch categories");
  return (await res.json()) as { id: number; name: string; slug: string }[];
}

export async function fetchCities() {
  const res = await fetch(`${API_BASE_URL}/api/listings/cities/`);
  if (!res.ok) throw new Error("Failed to fetch cities");
  return (await res.json()) as {
    id: number;
    name: string;
    slug: string;
    country: { id: number; name: string; slug: string };
  }[];
}

export type UiTextResponse = {
  group: number; // id
  language: string;
  data: Record<string, string>;
  updated_at: string;
};

export async function fetchHeroEffectSettings(): Promise<HeroEffectSettings> {
  const res = await fetch(`${API_BASE_URL}/api/ui/hero-effects/`, {
    cache: 'no-store'
  });
  if (!res.ok) {
    throw new Error("Failed to fetch hero effect settings");
  }
  return (await res.json()) as HeroEffectSettings;
}

export async function fetchUiText(
  groupKey: string,
  lang: string
): Promise<UiTextResponse> {
  const res = await fetch(
    `${API_BASE_URL}/api/ui/texts/${encodeURIComponent(
      groupKey
    )}/?lang=${encodeURIComponent(lang)}`
  );
  if (!res.ok) {
    throw new Error(
      `Failed to fetch UI text for group '${groupKey}' and lang '${lang}'`
    );
  }
  return (await res.json()) as UiTextResponse;
}

// BLOG TYPES

export type BlogPostListItem = {
  id: number;
  slug: string;
  status: string;
  published_at: string | null;
  hero_image_url: string;
  title: string;
  excerpt: string;
  language: string;
  seo_title: string;
  seo_description: string;
};

export type BlogPostListResponse = BlogPostListItem[];

export type BlogCategoryTranslation = {
  language: string;
  name: string;
  slug: string;
  description: string;
};

export type BlogCategory = {
  id: number;
  key: string;
  translations: BlogCategoryTranslation[];
};

export type BlogPostTranslation = {
  language: string;
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  seo_title: string;
  seo_description: string;
  is_published: boolean;
  updated_at: string;
};

export type BlogPostDetail = {
  id: number;
  slug: string;
  status: string;
  published_at: string | null;
  hero_image_url: string;
  translation: BlogPostTranslation;
  categories: BlogCategory[];
};

// SIDEBAR TYPES

export type SidebarItem = {
  id: number;
  slot: string;
  title: string;
  item_type: string;
  content_html: string;
  content_text: string;
  image_url: string;
  link_url: string;
  link_text: string;
  order: number;
  is_active: boolean;
  css_classes: string;
};

// BLOG HELPERS

export async function fetchBlogPosts(params: {
  lang: string;
  category?: string;
  slugs?: string[];
  search?: string;
}): Promise<BlogPostListResponse> {
  const sp = new URLSearchParams();
  sp.set("lang", params.lang);
  if (params.category) sp.set("category", params.category);
  if (params.slugs?.length) sp.set("slugs", params.slugs.join(","));
  if (params.search) sp.set("search", params.search);

  const res = await fetch(
    `${API_BASE_URL}/api/blog/?${sp.toString()}`
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch blog posts (${res.status})`);
  }
  const json = await res.json();
  
  // Safety guard: ensure we always return an array
  if (!Array.isArray(json)) {
    debugWarn("Blog posts API did not return an array, returning empty array instead");
    return [];
  }
  
  return json as BlogPostListResponse;
}

export async function fetchBlogSlugById(
  postId: number,
  lang: string
): Promise<string | null> {
  const sp = new URLSearchParams();
  sp.set("lang", lang);

  try {
    const res = await fetch(`${API_BASE_URL}/api/blog/?${sp.toString()}`);
    if (!res.ok) {
      return null;
    }
    const json = await res.json();
    if (!Array.isArray(json)) {
      return null;
    }
    const match = (json as BlogPostListResponse).find((item) => item.id === postId);
    return match?.slug || null;
  } catch (error) {
    debugWarn("Failed to map blog slug by id.", error);
    return null;
  }
}

export async function fetchBlogPost(params: {
  slug: string;
  lang: string;
}): Promise<BlogPostDetail | null> {
  const sp = new URLSearchParams();
  sp.set("lang", params.lang);

  const res = await fetch(
    `${API_BASE_URL}/api/blog/${encodeURIComponent(
      params.slug
    )}/?${sp.toString()}`
  );
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`Failed to fetch blog post (${res.status})`);
  }
  return (await res.json()) as BlogPostDetail;
}

export async function fetchBlogCategories(lang: string = "en"): Promise<BlogCategory[]> {
  const res = await fetch(`${API_BASE_URL}/api/blog/categories/?lang=${encodeURIComponent(lang)}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch blog categories (${res.status})`);
  }
  const json = await res.json();
  
  // Safety guard: ensure we always return an array
  if (!Array.isArray(json)) {
    debugWarn("Blog categories API did not return an array, returning empty array instead");
    return [];
  }
  
  return json as BlogCategory[];
}

export async function fetchBusinessDetail(params: {
  slug: string;
  lang: string;
  countrySlug?: string;
  citySlug?: string;
  countryId?: number;
  cityId?: number;
}): Promise<BusinessDetail> {
  const sp = new URLSearchParams();
  sp.set("lang", params.lang);
  sp.set("include_localized_paths", "1");
  if (params.countrySlug) sp.set("country", params.countrySlug);
  if (params.citySlug) sp.set("city", params.citySlug);
  if (params.countryId) sp.set("country_id", String(params.countryId));
  if (params.cityId) sp.set("city_id", String(params.cityId));

  const res = await fetch(
    `${API_BASE_URL}/api/listings/businesses/${encodeURIComponent(
      params.slug
    )}/?${sp.toString()}`,
    { cache: "no-store" }
  );
  if (!res.ok) {
    await discardFetchResponseBody(res);
    throw new Error(`Failed to fetch business detail (${res.status})`);
  }
  return (await res.json()) as BusinessDetail;
}

// SIDEBAR HELPER

export async function fetchSidebarItems(params: {
  slot: string;
  lang: string;
}): Promise<SidebarItem[]> {
  const sp = new URLSearchParams();
  sp.set("slot", params.slot);
  sp.set("lang", params.lang);

  const res = await fetch(
    `${API_BASE_URL}/api/ui/sidebar/?${sp.toString()}`
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch sidebar items (${res.status})`);
  }
  return (await res.json()) as SidebarItem[];
}

// CMS API Types
export type SectionItem = {
  id: number;
  order: number;
  title: string;
  subtitle: string;
  icon: string;
  href: string;
  badge: string;
  meta: Record<string, any>;
};

export type Section = {
  id: number;
  key: string;
  type: string;
  order: number;
  active: boolean;
  settings: Record<string, any>;
  title: string;
  subtitle: string;
  body: string;
  cta_label: string;
  cta_href: string;
  cta_secondary_label: string;
  cta_secondary_href: string;
  items: SectionItem[];
};

export type PageData = {
  key: string;
  active: boolean;
  sections: Section[];
};

// Fetch page content from CMS
export async function fetchPage(key: string, lang?: string): Promise<PageData> {
  const url = `${API_BASE_URL}/api/pages/${key}/`;
  
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch page (${res.status})`);
  }
  
  return (await res.json()) as PageData;
}


