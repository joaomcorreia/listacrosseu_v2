import { NextRequest, NextResponse } from "next/server";
import { INTERNAL_BACKEND_URL } from "@/lib/env.server";

export async function GET(request: NextRequest) {
  try {
    const params = new URL(request.url).searchParams;
    const query = new URLSearchParams();
    for (const key of ["q", "lang", "limit"]) {
      const value = params.get(key);
      if (value) query.set(key, value);
    }
    const response = await fetch(`${INTERNAL_BACKEND_URL}/api/listings/search-suggestions/?${query.toString()}`, { headers: { Accept: "application/json" }, cache: "no-store" });
    const data = await response.json().catch(() => ({ error: "Invalid backend response" }));
    return NextResponse.json(data, { status: response.status });
  } catch {
    return NextResponse.json({ error: "Suggestion service unavailable" }, { status: 502 });
  }
}
