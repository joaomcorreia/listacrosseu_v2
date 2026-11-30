import { NextResponse } from "next/server";

import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import { debugLog } from "@/lib/debug";
import { discardFetchResponseBody } from "@/lib/discard-fetch-response-body";

export async function GET() {
  try {
    const url = `${INTERNAL_BACKEND_URL}/api/listings/countries/stats/`;
    debugLog("Country Stats API Proxy URL:", url);
    const response = await fetch(url, { cache: "no-store", headers: { Accept: "application/json" } });
    if (!response.ok) {
      await discardFetchResponseBody(response);
      return NextResponse.json(
        { error: "Failed to fetch country stats" },
        { status: response.status },
      );
    }
    return NextResponse.json(await response.json(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Country Stats API Exception:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
