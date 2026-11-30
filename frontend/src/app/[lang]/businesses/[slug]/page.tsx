import { notFound, permanentRedirect } from "next/navigation";
import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import { discardFetchResponseBody } from "@/lib/discard-fetch-response-body";
import { getBusinessCanonicalPath } from "@/lib/businessUrls";

export default async function LegacyBusinessDetailPage({
  params,
}: {
  params: Promise<{ lang: string; slug: string }>;
}) {
  const { lang, slug } = await params;
  const response = await fetch(`${INTERNAL_BACKEND_URL}/api/listings/businesses/${encodeURIComponent(slug)}/?lang=${encodeURIComponent(lang)}`, { cache: "no-store" });
  if (!response.ok) {
    await discardFetchResponseBody(response);
    notFound();
  }
  const business = await response.json();
  permanentRedirect(getBusinessCanonicalPath(business, lang));
}
