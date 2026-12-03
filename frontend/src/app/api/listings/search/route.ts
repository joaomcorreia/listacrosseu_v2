import { NextRequest, NextResponse } from "next/server";

import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import { discardFetchResponseBody } from "@/lib/discard-fetch-response-body";
import { debugLog } from "@/lib/debug";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") || "";
    const lang = searchParams.get("lang") || "";
    const location = searchParams.get("location") || "";
    const country = searchParams.get("country") || "";
    const city = searchParams.get("city") || "";
    const category = searchParams.get("category") || "";
    const categoryAny = (searchParams.get("category_any") || "").split(",").map((value) => value.trim()).filter(Boolean).slice(0, 12);
    const excludeIds = searchParams.getAll("exclude_ids").filter((value) => /^\d+$/.test(value)).slice(0, 20);
    const town = searchParams.get("town") || "";
    const isMicro = searchParams.get("is_micro") === "true";
    const tier = searchParams.get("tier") || "";
    const claimableOnly = searchParams.get("claimable_only") === "1";
    const limit = parseInt(searchParams.get("limit") || "20", 10);
    const offset = parseInt(searchParams.get("offset") || "0", 10);

    debugLog("Next.js API Search Request:", { q, location, country, city, category, town, lang, isMicro, limit, offset });

    const backendParams = new URLSearchParams();
    if (q) backendParams.append("q", q);
    if (lang) backendParams.append("lang", lang);
    if (location) backendParams.append("location", location);
    if (country) backendParams.append("country", country);
    if (city) backendParams.append("city", city.trim().toLowerCase());
    if (category) backendParams.append("category", category);
    if (categoryAny.length) backendParams.append("category_any", categoryAny.join(","));
    excludeIds.forEach((id) => backendParams.append("exclude_ids", id));
    if (town) backendParams.append("town", town);
    if (isMicro) backendParams.append("is_micro", "true");
    if (claimableOnly) backendParams.append("claimable_only", "1");
    else if (tier) backendParams.append("tier", tier);
    backendParams.append("limit", limit.toString());
    backendParams.append("offset", offset.toString());

    const url = `${INTERNAL_BACKEND_URL}/api/listings/businesses/search/?${backendParams.toString()}`;
    debugLog("Backend URL:", url);

    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) {
      await discardFetchResponseBody(response);
      return NextResponse.json(
        { error: "Failed to fetch businesses from backend" },
        { status: response.status },
      );
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error("Next.js API Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
