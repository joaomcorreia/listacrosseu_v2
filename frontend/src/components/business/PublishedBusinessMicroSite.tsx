'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import BusinessMicroSiteExample from '@/components/BusinessMicroSiteExample';
import type { ClaimedListingViewData } from './ClaimedListingRenderer';
import { getBusinessMicroSiteScreen1Copy } from '@/i18n/translations';

type Screen = 0 | 1 | 2 | 3 | 4 | 5;
type Props = { listing: ClaimedListingViewData; lang: string };

function hasText(value?: string) { return Boolean(value?.trim()); }

export default function PublishedBusinessMicroSite({ listing, lang }: Props) {
  const [activeScreen, setActiveScreen] = useState<Screen>(0);
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      console.debug('PUBLIC BUSINESS RENDERER: PublishedBusinessMicroSite', { businessName: listing.name, lang });
    }
  }, [lang, listing.name]);
  const screens = useMemo(() => ({
    about: hasText(listing.description) || hasText(listing.section_1_title),
    whatWeDo: hasText(listing.description_2) || hasText(listing.section_2_title),
    whyChoose: hasText(listing.description_3) || hasText(listing.section_3_title),
    photos: Boolean(listing.gallery_images?.some(hasText)),
    contact: [listing.address, listing.address_line1, listing.postal_code, listing.phone, listing.website, listing.contact_email, listing.whatsapp_number, ...(listing.languages || [])].some(hasText),
  }), [listing]);
  const visible = useMemo(() => [0, screens.about ? 1 : -1, screens.whatWeDo ? 2 : -1, screens.whyChoose ? 3 : -1, screens.photos ? 4 : -1, screens.contact ? 5 : -1].filter((index): index is number => index >= 0), [screens]);
  const activeIndex = visible.includes(activeScreen) ? activeScreen : (visible[0] as Screen);
  const activePosition = visible.indexOf(activeIndex);
  const previous = activePosition > 0 ? visible[activePosition - 1] as Screen : undefined;
  const next = activePosition >= 0 && activePosition < visible.length - 1 ? visible[activePosition + 1] as Screen : undefined;
  const menuStates = [0, 1, 2, 3, 4, 5].map((index) => index === activeIndex ? 'current' : visible.includes(index) && visible.indexOf(index) < activePosition ? 'completed' : 'future') as Array<'current' | 'completed' | 'future'>;
  const category = listing.category ? { ...listing.category } : undefined;
  const location = [listing.city?.localized_name || listing.city?.name, listing.country?.localized_name || listing.country?.name].filter(Boolean).join(', ');
  const background = listing.background_image;
  const common = {
    lang, activeMenuItem: activeIndex, menuStates, onNavigate: (index: number) => { if (visible.includes(index)) setActiveScreen(index as Screen); },
    visibleMenuItems: visible, showForwardAction: Boolean(next), showServicesPreview: false,
    category, additionalCategories: listing.additional_categories || [], businessName: listing.name, businessType: listing.business_type,
    locationLabel: location, cityName: listing.city?.localized_name || listing.city?.name, countryName: listing.country?.localized_name || listing.country?.name, countryCode: listing.country?.code, backgroundImage: background, logoUrl: listing.logo_url,
    accentColor: listing.accent_color, overlayColor: listing.overlay_color, overlayOpacity: listing.overlay_opacity,
    spokenLanguages: listing.languages || [], website: listing.website || '',
  };
  const textPanel = (title: string, text?: string) => <div className="mx-auto w-full max-w-3xl rounded-2xl border border-white/20 bg-slate-950/60 p-5 text-left backdrop-blur-md"><h3 className="text-xl font-black text-white">{title}</h3>{hasText(text) && <p className="mt-3 whitespace-pre-line text-base leading-7 text-white/90">{text}</p>}</div>;
  let footer: ReactNode = null;
  const menuLabels = getBusinessMicroSiteScreen1Copy(lang).menu;
  if (activeIndex === 0) footer = listing.description ? textPanel(listing.section_1_title || menuLabels[1], listing.description) : null;
  if (activeIndex === 1) footer = textPanel(listing.section_1_title || menuLabels[1], listing.description);
  if (activeIndex === 2) footer = textPanel(listing.section_2_title || menuLabels[2], listing.description_2);
  if (activeIndex === 3) footer = textPanel(listing.section_3_title || menuLabels[3], listing.description_3);
  if (activeIndex === 4) footer = <div className="grid w-full max-w-5xl grid-cols-2 gap-4 sm:grid-cols-4">{(listing.gallery_images || []).filter(hasText).map((photo, index) => <img key={`${photo}-${index}`} src={photo} alt={`${listing.name} photo ${index + 1}`} className="aspect-[4/3] w-full rounded-xl object-cover" />)}</div>;
  if (activeIndex === 5) footer = <div className="mx-auto w-full max-w-3xl rounded-2xl border border-white/20 bg-slate-950/60 p-5 text-left text-base leading-8 text-white/90 backdrop-blur-md">{[listing.address_line1 || listing.address, listing.postal_code, listing.phone, listing.contact_email, listing.website, listing.whatsapp_number].filter(hasText).map((value) => <p key={value}>{value}</p>)}</div>;
  return <div data-public-business-renderer={process.env.NODE_ENV !== 'production' ? 'PublishedBusinessMicroSite' : undefined}><BusinessMicroSiteExample {...common} footerControls={footer} backLabel={previous === undefined ? undefined : `← ${menuLabels[previous]}`} onBack={previous === undefined ? undefined : () => setActiveScreen(previous)} forwardLabel={next === undefined ? undefined : `${menuLabels[next]} →`} onForward={next === undefined ? undefined : () => setActiveScreen(next)} /></div>;
}
