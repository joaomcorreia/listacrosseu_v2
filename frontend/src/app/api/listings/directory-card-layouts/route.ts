import { NextResponse } from "next/server";
import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import { discardFetchResponseBody } from "@/lib/discard-fetch-response-body";

export async function GET() {
  try {
    const response = await fetch(`${INTERNAL_BACKEND_URL}/api/listings/directory-card-layouts/`, {
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
    });
    if (!response.ok) {
      await discardFetchResponseBody(response);
      return NextResponse.json({ error: "Failed to fetch directory card layouts" }, { status: response.status });
    }
    return NextResponse.json(await response.json(), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Directory card layouts are temporarily unavailable" }, { status: 503 });
  }
}
