import { NextResponse } from "next/server";
import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import { normalizeSitemapHosts } from "@/lib/sitemap-proxy";
import { GENERATED_WEBSITES_ENABLED } from "@/lib/env.public";
import { hideGeneratedWebsiteMarketingFromSitemap } from "@/lib/generated-website-marketing";
import { discardFetchResponseBody } from "@/lib/discard-fetch-response-body";

export async function GET() {
  try {
    const response = await fetch(`${INTERNAL_BACKEND_URL}/sitemap.xml`, {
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
    const xml = normalizeSitemapHosts(publicXml);
    return new NextResponse(xml, {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=3600, s-maxage=3600",
      },
    });
  } catch {
    return new NextResponse("Unable to load sitemap", { status: 502 });
  }
}

