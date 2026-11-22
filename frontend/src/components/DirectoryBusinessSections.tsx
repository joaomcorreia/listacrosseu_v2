"use client";

import BusinessCard from "@/components/BusinessCard";
import ClaimedBusinessCard from "@/components/ClaimedBusinessCard";
import DirectoryBusinessList from "@/components/DirectoryBusinessList";
import type { Business } from "@/lib/api/listings";
import type { DirectoryView } from "@/components/DirectoryViewToggle";

const labels: Record<string, { claimed: string; other: string }> = {
  en: { claimed: "Top matches for your search", other: "More businesses" },
  pt: { claimed: "Mais relevantes para a sua pesquisa", other: "Mais empresas" },
  nl: { claimed: "Beste resultaten voor uw zoekopdracht", other: "Meer bedrijven" },
  fr: { claimed: "Meilleurs résultats pour votre recherche", other: "Plus d’entreprises" },
  de: { claimed: "Beste Treffer für Ihre Suche", other: "Weitere Unternehmen" },
  es: { claimed: "Mejores resultados para tu búsqueda", other: "Más empresas" },
};

function BusinessResults({ businesses, view, lang, onClaim, spotlight = false, alignClaimedStart = false }: { businesses: Business[]; view: DirectoryView; lang: string; onClaim?: (business: Business) => void; spotlight?: boolean; alignClaimedStart?: boolean }) {
  if (view === "list") return <DirectoryBusinessList businesses={businesses} lang={lang} />;
  return spotlight ? <div className={`claimed-business-grid${alignClaimedStart ? " claimed-business-grid--start" : ""}`}>{businesses.map((business) => <ClaimedBusinessCard key={business.id} business={business as any} lang={lang} />)}</div> : <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">{businesses.map((business) => <BusinessCard key={business.id} business={business as any} onClaim={onClaim ? () => onClaim(business) : undefined} lang={lang} />)}</div>;
}

export default function DirectoryBusinessSections({ businesses, view, lang, onClaim, claimedOnly = false, excludeIds = [], claimedTitle, alignClaimedStart = false }: { businesses: Business[]; view: DirectoryView; lang: string; onClaim?: (business: Business) => void; claimedOnly?: boolean; excludeIds?: number[]; claimedTitle?: string; alignClaimedStart?: boolean }) {
  const copy = labels[lang] || labels.en;
  const excluded = new Set(excludeIds);
  const uniqueBusinesses = Array.from(new Map(businesses.filter((business) => !excluded.has(business.id)).map((business) => [business.id, business])).values());
  const claimed = uniqueBusinesses
    .filter((business) => business.claimed_listing_published === true)
    .sort((a, b) => String(b.claimed_published_at || '').localeCompare(String(a.claimed_published_at || '')));
  const other = uniqueBusinesses.filter((business) => business.claimed_listing_published !== true);
  return <div className="space-y-10">
    {claimed.length > 0 && <section aria-labelledby="claimed-businesses-heading"><h2 id="claimed-businesses-heading" className="mb-4 text-2xl font-bold text-slate-900">{claimedTitle || copy.claimed}</h2><BusinessResults businesses={claimed} view={view} lang={lang} onClaim={onClaim} spotlight alignClaimedStart={alignClaimedStart} /></section>}
    {!claimedOnly && other.length > 0 && <section aria-labelledby="other-businesses-heading"><h2 id="other-businesses-heading" className="mb-4 text-2xl font-bold text-slate-900">{copy.other}</h2><BusinessResults businesses={other} view={view} lang={lang} onClaim={onClaim} /></section>}
  </div>;
}
