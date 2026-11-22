import { NextRequest, NextResponse } from "next/server";

import { INTERNAL_BACKEND_URL } from "@/lib/env.server";

export async function GET(request: NextRequest) {
  const searchParams = new URL(request.url).searchParams;
  const params = new URLSearchParams();
  for (const key of ["country", "category", "lang", "preview_limit"]) {
    const value = searchParams.get(key);
    if (value) params.set(key, value);
  }

  try {
    const response = await fetch(
      `${INTERNAL_BACKEND_URL}/api/listings/businesses/country-category-groups/?${params.toString()}`,
      { headers: { Accept: "application/json" }, cache: "no-store" },
    );
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch {
    return NextResponse.json({ detail: "Unable to load category cities" }, { status: 502 });
  }
}
