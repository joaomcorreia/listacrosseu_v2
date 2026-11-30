import { NextResponse } from "next/server";
import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import { GENERATED_WEBSITES_ENABLED } from "@/lib/env.public";
import { hideGeneratedWebsiteMarketingFromSitemap } from "@/lib/generated-website-marketing";
import { discardFetchResponseBody } from "@/lib/discard-fetch-response-body";

const CANONICAL_SITEMAP_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(process.env.NEXT_PUBLIC_SITE_URL || "")
  ? "https://listacross.eu"
  : (process.env.NEXT_PUBLIC_SITE_URL || "https://listacross.eu").replace(/\/+$/g, "");

export function normalizeSitemapHosts(xml: string): string {
  return xml.replace(/(<loc>)(https?:\/\/[^<]+)(<\/loc>)/g, (_match, open, value, close) => {
    try {
      const parsed = new URL(value);
      return `${open}${CANONICAL_SITEMAP_ORIGIN}${parsed.pathname}${parsed.search}${close}`;
    } catch {
      return `${open}${value}${close}`;
    }
  });
}

export async function proxySitemap(section: string) {
  try {
    const response = await fetch(`${INTERNAL_BACKEND_URL}/sitemap-${section}.xml`, {
      cache: "no-store",
    });

    if (!response.ok) {
      await discardFetchResponseBody(response);
      return new NextResponse("Unable to load sitemap", { status: 502 });
    }

    const sourceXml = await response.text();
    const publicXml = GENERATED_WEBSITES_ENABLED
      ? sourceXml
      : hideGeneratedWebsiteMarketingFromSitemap(sourceXml);

    return new NextResponse(normalizeSitemapHosts(publicXml), {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=3600, s-maxage=3600",
      },
    });
  } catch {
    return new NextResponse("Unable to load sitemap", { status: 502 });
  }
}

