export const GENERATED_WEBSITE_MARKETING_SLUGS = [
  "generated-business-website",
  "get-your-business-online-free",
  "get-your-small-business-online-fast",
  "promote-your-business-for-free",
  "advertise-your-business-online-free",
  "free-online-presence-for-small-business",
  "create-a-business-page-free",
  "put-your-business-online",
] as const;

const GENERATED_WEBSITE_MARKETING_PATHS = new Set([
  ...GENERATED_WEBSITE_MARKETING_SLUGS.map((slug) => `/${slug}`),
  "/pricing",
]);

export function isGeneratedWebsiteMarketingPath(pathname: string): boolean {
  const normalizedPath = pathname.replace(/\/+$/, "") || "/";
  const segments = normalizedPath.split("/").filter(Boolean);
  const pathWithoutLanguage = segments.length > 1 ? `/${segments.slice(1).join("/")}` : normalizedPath;

  return GENERATED_WEBSITE_MARKETING_PATHS.has(pathWithoutLanguage);
}

export function hideGeneratedWebsiteMarketingFromSitemap(xml: string): string {
  const withoutMarketingUrls = xml.replace(/\s*<url>[\s\S]*?<\/url>/g, (entry) => {
    const location = entry.match(/<loc>([^<]+)<\/loc>/)?.[1];
    if (!location) return entry;

    try {
      return isGeneratedWebsiteMarketingPath(new URL(location).pathname) ? "" : entry;
    } catch {
      return entry;
    }
  });

  return withoutMarketingUrls.replace(/\s*<sitemap>[\s\S]*?<\/sitemap>/g, (entry) => {
    return entry.includes("sitemap-generated-websites.xml") ? "" : entry;
  });
}

