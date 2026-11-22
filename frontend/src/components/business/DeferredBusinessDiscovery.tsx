import { Suspense } from "react";
import type { BusinessDetail } from "@/lib/api";
import { fetchBusinessDiscovery } from "@/lib/business-discovery";
import BusinessDiscoverySections from "./BusinessDiscoverySections";

async function Recommendations({ business, lang }: { business: BusinessDetail; lang: string }) {
  const discovery = await fetchBusinessDiscovery(business, lang);
  return <BusinessDiscoverySections discovery={discovery} lang={lang}
    cityName={business.city?.localized_name || business.city?.name}
    citySlug={business.city?.localized_slug || business.city?.slug}
    countryName={business.country?.localized_name || business.country?.name}
    countrySlug={business.country?.localized_slug || business.country?.slug} />;
}

export default function DeferredBusinessDiscovery(props: { business: BusinessDetail; lang: string }) {
  return <Suspense fallback={<div aria-busy="true" className="min-h-24 border-t border-slate-100" />}>
    <Recommendations {...props} />
  </Suspense>;
}
