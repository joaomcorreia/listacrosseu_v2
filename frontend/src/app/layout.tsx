import type { Metadata } from "next";

import { GLOBAL_NOINDEX_ENABLED, GOOGLE_SITE_VERIFICATION, PUBLIC_SITE_URL } from "@/lib/env.public";
import AnalyticsConsent from "@/components/AnalyticsConsent";
import { headers } from "next/headers";
import { normalizeLang, SUPPORTED_LANGS } from "@/lib/lang";

import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(PUBLIC_SITE_URL),
  title: "ListAcross EU",
  description: "European Business Directory",
  verification: {
    google: GOOGLE_SITE_VERIFICATION || undefined,
  },
  robots: GLOBAL_NOINDEX_ENABLED
    ? {
        index: false,
        follow: false,
      }
    : undefined,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const requestHeaders = await headers();
  const requestedLang = requestHeaders.get("x-listacrosseu-lang") || "en";
  const documentLang = SUPPORTED_LANGS.includes(requestedLang as typeof SUPPORTED_LANGS[number])
    ? normalizeLang(requestedLang)
    : "en";

  return (
    <html lang={documentLang}>
      <body className="antialiased">
        {children}
        <AnalyticsConsent
          gaMeasurementId={process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID}
          clarityProjectId={process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID}
        />
      </body>
    </html>
  );
}
