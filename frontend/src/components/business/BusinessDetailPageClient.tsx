'use client';

import type { ReactNode } from 'react';

import type { BusinessDetail } from '@/lib/api';
import type { BusinessDiscovery } from './BusinessDiscoverySections';
import BusinessDiscoverySections from './BusinessDiscoverySections';

import { BusinessHeader } from './BusinessHeader';
import { BusinessContent } from './BusinessContent';
import { ContactSection } from './ContactSection';
import { FreeBusinessDetailPage, type RelatedBusiness } from './FreeBusinessDetailPage';
import ClaimedListingRenderer from './ClaimedListingRenderer';
import { getBusinessCanonicalPath } from '@/lib/businessUrls';
import { PUBLIC_SITE_URL } from '@/lib/env.public';

type BusinessDetailPageClientProps = {
  business?: BusinessDetail;
  lang?: string;
  relatedBusinesses?: RelatedBusiness[];
  relatedHeading?: string;
  discovery?: BusinessDiscovery; discoverySlot?: ReactNode;
};

function buildBusinessAddress(business: BusinessDetail) {
  const address = {
    '@type': 'PostalAddress',
    ...(business.country?.name && { addressCountry: business.country.name }),
    ...(business.city?.name && { addressLocality: business.city.name }),
    ...(business.address_line1 && { streetAddress: business.address_line1 }),
    ...(business.postal_code && { postalCode: business.postal_code }),
  };
  return Object.keys(address).length > 1 ? address : undefined;
}

export function BusinessDetailPageClient({ business, lang = 'en', relatedBusinesses = [], relatedHeading, discovery, discoverySlot }: BusinessDetailPageClientProps) {
  if (!business) {
    return null;
  }

  if (business.claimed_listing_published) {
    return <div className="min-h-screen bg-white">
      <section className="w-full" aria-label="Published Business MicroSite">
        <ClaimedListingRenderer listing={business} lang={lang} />
      </section>
      <div className="container mx-auto px-4">{discoverySlot}{discovery && <div className="mt-10"><BusinessDiscoverySections discovery={discovery} lang={lang} cityName={business.city?.localized_name || business.city?.name} citySlug={business.city?.localized_slug || business.city?.slug} countryName={business.country?.localized_name || business.country?.name} countrySlug={business.country?.localized_slug || business.country?.slug} /></div>}</div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
        '@context': 'https://schema.org', '@type': 'LocalBusiness', name: business.name,
        ...(business.description && { description: business.description }),
        url: `${PUBLIC_SITE_URL}${getBusinessCanonicalPath(business, lang)}`,
        ...(business.phone && { telephone: business.phone }),
        ...(buildBusinessAddress(business) && { address: buildBusinessAddress(business) }),
      }) }} />
    </div>;
  }

  if (business.tier === 'free' || (business.tier === 'claimed' && !business.claimed_listing_published)) {
    return <FreeBusinessDetailPage business={business} discovery={discovery} discoverySlot={discoverySlot} relatedBusinesses={relatedBusinesses} relatedHeading={relatedHeading} lang={lang} />;
  }

  const getTierStyles = (tier: BusinessDetail['tier']) => {
    switch (tier) {
      case 'claimed':
        return {
          borderColor: 'border-blue-200',
          accentColor: 'text-blue-600',
          bgColor: 'bg-blue-50',
        };
      case 'premium':
        return {
          borderColor: 'border-orange-200',
          accentColor: 'text-orange-600',
          bgColor: 'bg-orange-50',
        };
      case 'free':
      default:
        return {
          borderColor: 'border-gray-200',
          accentColor: 'text-gray-600',
          bgColor: 'bg-gray-50',
        };
    }
  };

  const tierStyles = getTierStyles(business.tier);

  return (
    <div className="min-h-screen bg-white" data-business-renderer={process.env.NODE_ENV !== 'production' ? 'premium-generated' : undefined}>
      <BusinessHeader business={business as never} tierStyles={tierStyles} lang={lang} />

      <div className="container mx-auto px-4 py-8">
        <BusinessContent business={business as never} tierStyles={tierStyles} lang={lang} />

        {business.tier === 'premium' && (
          <div className="mt-12">
            <ContactSection business={business as never} tierStyles={tierStyles} lang={lang} />
          </div>
        )}

        {discoverySlot}{discovery && <div className="mt-10"><BusinessDiscoverySections discovery={discovery} lang={lang} cityName={business.city?.localized_name || business.city?.name} citySlug={business.city?.localized_slug || business.city?.slug} countryName={business.country?.localized_name || business.country?.name} countrySlug={business.country?.localized_slug || business.country?.slug} /></div>}
      </div>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'LocalBusiness',
            name: business.name,
            ...(buildBusinessAddress(business) && { address: buildBusinessAddress(business) }),
            ...(business.phone && { telephone: business.phone }),
            url: `${PUBLIC_SITE_URL}${getBusinessCanonicalPath(business, lang)}`,
            ...(business.description && { description: business.description }),
            ...(business.latitude && business.longitude && {
              geo: {
                '@type': 'GeoCoordinates',
                latitude: business.latitude,
                longitude: business.longitude,
              },
            }),
          }),
        }}
      />
    </div>
  );
}

export default BusinessDetailPageClient;
