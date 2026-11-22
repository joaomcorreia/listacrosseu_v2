import { NextResponse } from "next/server";
import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import { normalizeSitemapHosts } from "@/lib/sitemap-proxy";

export async function GET() {
  try {
    const response = await fetch(`${INTERNAL_BACKEND_URL}/sitemap.xml`, {
      cache: "no-store",
    });

    if (!response.ok) {
      return new NextResponse("Unable to load sitemap", { status: 502 });
    }

    const xml = normalizeSitemapHosts(await response.text());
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
