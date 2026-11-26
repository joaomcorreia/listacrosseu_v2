import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { generatedWebsiteRewriteUrl, resolveGeneratedWebsiteHost } from "./src/lib/generated-host";
import { internalRewriteUrl } from "./src/lib/internal-rewrite";
import { internalPath, localizedLegacyPath, localizedPath } from "./src/lib/localized-routes";

const supportedLangs = new Set(["en", "nl", "pt", "fr", "de", "es"]);
const knownRoutes = new Set([
  "admin",
  "ai-visibility",
  "blog",
  "business",
  "businesses",
  "business-visibility",
  "categories",
  "check-email",
  "cities",
  "claim",
  "countries",
  "dashboard",
  "data-sources",
  "generated",
  "get-found-online",
  "list-your-business-free",
  "generated-business-website",
  "free-business-listing-belgium",
  "free-business-listing-antwerp",
  "free-business-listing-anderlecht",
  "free-business-listing-brussels",
  "free-business-listing-ghent",
  "free-business-listing-liege",
  "free-business-listing-charleroi",
  "free-business-listing-leuven",
  "free-business-listing-mechelen",
  "free-business-listing-hasselt",
  "free-business-listing-bruges",
  "get-your-business-online-free",
  "get-your-small-business-online-fast",
  "advertise-your-business-online-free",
  "free-online-presence-for-small-business",
  "create-a-business-page-free",
  "put-your-business-online",
  "list-your-business",
  "locations",
  "login",
  "promote-your-business-free",
  "search",
  "signup",
  "towns",
  "api",
  "_next",
  "favicon.ico",
  "about",
  "cookies",
  "how-it-works",
  "places",
  "pricing",
  "privacy",
  "terms",
  "verify",
  "verify-account",
  "premium-preview",
]);

function publicRedirectOrigin(request: NextRequest): string {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/g, "");
  if (configured && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(configured)) return configured;
  return request.nextUrl.origin;
}

function isMalformedRouteSegment(segment: string): boolean {
  return segment === "$" || /^\{[^{}]+\}$/.test(segment);
}

function isCanonicalSearchPath(pathname: string): boolean {
  const segments = pathname.split("/").filter(Boolean);
  return segments.length === 2 && supportedLangs.has(segments[0]) && segments[1] === "search";
}

function applyNoIndexHeader(response: NextResponse): NextResponse {
  if (process.env.NEXT_PUBLIC_STAGING_NOINDEX === "1") {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return response;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const generatedWebsiteSlug = resolveGeneratedWebsiteHost(request.headers.get("host") || request.nextUrl.hostname);
  if (generatedWebsiteSlug && !pathname.startsWith("/_next/") && !pathname.startsWith("/api/") && !pathname.startsWith("/_generated-site/")) {
    const rewritten = generatedWebsiteRewriteUrl(request.url, generatedWebsiteSlug);
    const rewriteHeaders = new Headers(request.headers);
    const originalHost = request.headers.get("host");
    if (originalHost) rewriteHeaders.set("x-forwarded-host", originalHost);
    return applyNoIndexHeader(NextResponse.rewrite(rewritten, { request: { headers: rewriteHeaders } }));
  }
  const pathSegments = pathname.split("/").filter(Boolean);
  const requestHeaders = new Headers(request.headers);
  if (supportedLangs.has(pathSegments[0] || "")) {
    requestHeaders.set("x-listacrosseu-lang", pathSegments[0] || "en");
  }

  // Canonical Search routes are already physical App Router pages. Bypass all
  // localization rewrites so the resolver cannot rewrite /{lang}/search to
  // itself on Linux.
  if (isCanonicalSearchPath(pathname)) {
    return applyNoIndexHeader(NextResponse.next({ request: { headers: requestHeaders } }));
  }

  if (pathSegments.some(isMalformedRouteSegment)) {
    return applyNoIndexHeader(new NextResponse("Not Found", { status: 404 }));
  }

  const visualEditorEnabled =
    process.env.NODE_ENV === "production"
      ? process.env.PRODUCTION_ENABLE_VISUAL_HOMEPAGE_EDITOR === "1"
      : process.env.ENABLE_VISUAL_HOMEPAGE_EDITOR === "1";
  if (pathname.includes("/admin/visual/") && !visualEditorEnabled) {
    return applyNoIndexHeader(new NextResponse("Not Found", { status: 404 }));
  }

  if (pathname.startsWith("/api/")) {
    return applyNoIndexHeader(NextResponse.next({ request: { headers: requestHeaders } }));
  }

  if (pathSegments.length < 2) {
    return applyNoIndexHeader(NextResponse.next({ request: { headers: requestHeaders } }));
  }

  const [lang, secondSegment] = pathSegments;
  if (!supportedLangs.has(lang)) {
    return applyNoIndexHeader(NextResponse.next({ request: { headers: requestHeaders } }));
  }

  // A localized public alias is internally rewritten to the English route
  // segment (for example /pt/entrar -> /pt/login). Next runs the proxy again
  // for that rewritten request. Mark it so the second pass does not send the
  // request back to the localized alias and create a redirect loop.
  if (request.headers.get("x-listacrosseu-internal-rewrite") === "1") {
    return applyNoIndexHeader(NextResponse.next({ request: { headers: requestHeaders } }));
  }

  // Search is a reserved structural route. Rewrite its localized public
  // segment directly to the App Router page instead of allowing the generic
  // legacy/catch-all resolution below to reinterpret it as a directory page.
  const localizedSearchPath = localizedPath(lang, "search");
  if (pathname === localizedSearchPath || pathname === `${localizedSearchPath}/`) {
    return applyNoIndexHeader(NextResponse.next({ request: { headers: requestHeaders } }));
  }

  const canonicalListPath = localizedPath(lang, "list_business_free");
  if (secondSegment === "list-your-business") {
    const destination = new URL(canonicalListPath, publicRedirectOrigin(request));
    destination.search = request.nextUrl.search;
    return applyNoIndexHeader(NextResponse.redirect(destination, 301));
  }

  if (secondSegment === "businesses" && pathSegments.length === 2) {
    const destination = new URL(localizedLegacyPath(lang, pathname) || pathname, publicRedirectOrigin(request));
    if (destination.pathname !== pathname) {
      destination.search = request.nextUrl.search;
      return applyNoIndexHeader(NextResponse.redirect(destination, 301));
    }
  }

  // Data-backed legacy routes must reach their route page so it can resolve
  // localized records and redirect directly to the final canonical path.
  const dataBackedLegacyRoute = ["countries", "cities", "categories", "businesses", "business"].includes(secondSegment) && pathSegments.length > 2;
  if (lang !== "en" && knownRoutes.has(secondSegment) && !dataBackedLegacyRoute) {
    const legacyDestination = localizedLegacyPath(lang, pathname);
    if (legacyDestination && legacyDestination !== pathname) {
      const destination = new URL(legacyDestination, publicRedirectOrigin(request));
      destination.search = request.nextUrl.search;
      return applyNoIndexHeader(NextResponse.redirect(destination, 301));
    }
  }

  const localizedInternal = internalPath(pathname);
  if (localizedInternal && localizedInternal !== pathname) {
    const rewriteHeaders = new Headers(requestHeaders);
    rewriteHeaders.set("x-listacrosseu-internal-rewrite", "1");
    return applyNoIndexHeader(
      NextResponse.rewrite(internalRewriteUrl(request.url, localizedInternal, request.nextUrl.search), {
        request: { headers: rewriteHeaders },
      }),
    );
  }

  return applyNoIndexHeader(NextResponse.next({ request: { headers: requestHeaders } }));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
