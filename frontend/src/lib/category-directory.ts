import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import type { Category } from "@/lib/api/listings";
import { discardFetchResponseBody } from "@/lib/discard-fetch-response-body";

export async function fetchPopularCategories(lang: string, options: { country?: string; city?: string; town?: string } = {}) {
  const params = new URLSearchParams({ lang });
  Object.entries(options).forEach(([key, value]) => { if (value) params.set(key, value); });
  const response = await fetch(`${INTERNAL_BACKEND_URL}/api/listings/categories/?${params.toString()}`, { next: { revalidate: 900 } });
  if (!response.ok) {
    await discardFetchResponseBody(response);
    throw new Error(`Category directory request failed: ${response.status}`);
  }
  return response.json() as Promise<Category[]>;
}

export async function fetchHomepagePopularCategories(lang: string) {
  const params = new URLSearchParams({ lang });
  const response = await fetch(`${INTERNAL_BACKEND_URL}/api/listings/homepage-popular-categories/?${params.toString()}`, { next: { revalidate: 900 } });
  if (!response.ok) {
    await discardFetchResponseBody(response);
    throw new Error(`Homepage categories request failed: ${response.status}`);
  }
  return response.json() as Promise<Category[]>;
}
