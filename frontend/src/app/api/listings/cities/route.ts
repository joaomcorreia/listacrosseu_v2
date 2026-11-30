import { NextRequest, NextResponse } from "next/server";

import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import { discardFetchResponseBody } from "@/lib/discard-fetch-response-body";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const backendParams = new URLSearchParams();
    for (const key of ["country", "lang"]) {
      const value = searchParams.get(key);
      if (value) backendParams.set(key, value);
    }
    const query = backendParams.toString();
    const backendUrl = `${INTERNAL_BACKEND_URL}/api/listings/cities/${query ? `?${query}` : ""}`;

    const response = await fetch(backendUrl, {
      headers: { "Content-Type": "application/json" },
    });
    if (!response.ok) {
      await discardFetchResponseBody(response);
      return NextResponse.json(
        { error: "Failed to fetch cities from backend" },
        { status: response.status },
      );
    }
    return NextResponse.json(await response.json());
  } catch (error) {
    console.error("Cities API error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
