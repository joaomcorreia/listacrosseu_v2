import { NextRequest, NextResponse } from "next/server";

import { INTERNAL_BACKEND_URL } from "@/lib/env.server";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const country = searchParams.get("country") || "";
  const lang = searchParams.get("lang") || "en";
  const backendUrl = `${INTERNAL_BACKEND_URL}/api/listings/businesses/country-discovery/?${new URLSearchParams({ country, lang }).toString()}`;

  try {
    const response = await fetch(backendUrl, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch {
    return NextResponse.json({ error: "Failed to fetch country discovery data" }, { status: 502 });
  }
}
