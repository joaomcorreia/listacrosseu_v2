import { INTERNAL_BACKEND_URL } from '@/lib/env.server';
import type { ComponentProps } from 'react';
import type { HomepageClaimedGroup } from '@/lib/api/listings';
import ListingsMixedSection from './ListingsMixedSection';

export default async function HomepageDiscoverySection({section,lang='en'}:ComponentProps<typeof ListingsMixedSection>) {
  const query=new URLSearchParams({lang,limit:String(section.settings.limitPerCountry||10),max_countries:String(section.settings.maxCountries||10)});
  let groups:HomepageClaimedGroup[]=[];
  let error: string | undefined;
  try {
    const response=await fetch(`${INTERNAL_BACKEND_URL}/api/listings/businesses/homepage-discovery/?${query}`,{cache:'no-store'});
    if(!response.ok)throw new Error(`Discovery feed: ${response.status}`);
    groups=(await response.json()).groups;
  }catch{error='Unable to load businesses. Please try again later.';}
  return <ListingsMixedSection section={section} lang={lang} initialGroups={groups} initialError={error} />;
}
