'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import MicroSiteFrame, { type MicroSiteAppearance } from './MicroSiteFrame';
import { getMicroSiteUiCopy } from '@/i18n/translations';
import type { ClaimedListingViewData } from './ClaimedListingRenderer';
import MicroSiteFlag from './MicroSiteFlag';
import { ChevronLeft, ChevronRight, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { resolvePublishedMicrositeAppearance } from '@/lib/micrositeAppearance';
import { MICROSITE_PAGE_REGISTRY, MICROSITE_SYSTEM_PAGE_ORDER, normalizeMicrositePageOrder, resolvePublicMicrositePageIds, type RegisteredMicrositePageId } from '@/lib/microsite-page-order';
import MicroSiteLanguageSelector from './MicroSiteLanguageSelector';
import { grantGoogleMapsEmbedConsent, hasGoogleMapsEmbedConsent } from '@/lib/microsite-map-consent';
import { getOpeningHoursCopy, localizeMicroSiteHours, localizeMicroSiteWeekday, resolveMicroSiteOpeningStatus } from '@/lib/micrositeOpeningHours';

type Key = RegisteredMicrositePageId;
type Service = { name?: string; description?: string };
type CatalogCard = { id?: string; name?: string; description?: string };
type Hours = { day?: string; hours?: string };
type Faq = { question?: string; answer?: string };
type Listing = import('@/lib/micrositeVideos').MicroSiteExtras & ClaimedListingViewData & { services?: Service[]; products?: CatalogCard[]; microsite_services?: CatalogCard[]; opening_hours?: Hours[]; faq_items?: Faq[]; section_enabled?: Record<string, boolean>; microsite_backgrounds?: Record<string, string>; microsite_appearance?: Record<string, MicroSiteAppearance>; about_image?: string; about_image_disabled?: boolean; site_languages?: { primary?: string; ready?: string[] }; localized_paths?: Record<string, string>; canonical_path?: string; microsite_contact_map_enabled?: boolean; microsite_contact_qr_enabled?: boolean; is_owner_preview?: boolean };

const trim = (value?: string) => String(value || '').trim();
const UTILITY_NAVIGATION_ORDER: Key[] = ['hours', 'faq', 'contact'];
const shortText = (value: string, limit = 190) => {
  if (value.length <= limit) return value;
  const prefix = value.slice(0, limit);
  const wordEnd = prefix.lastIndexOf(' ');
  return `${prefix.slice(0, wordEnd > limit * 0.75 ? wordEnd : limit).trimEnd()}…`;
};
const phoneDigits = (value?: string) => trim(value).replace(/\D/g, '');
const telHref = (value?: string) => { const raw = trim(value); return raw ? (raw.startsWith('+') ? `+${phoneDigits(raw)}` : phoneDigits(raw)) : ''; };

function subsectionAppearanceStyle(appearance: MicroSiteAppearance): CSSProperties {
  const image = appearance.background_mode !== 'color' && appearance.background_image ? `url(${JSON.stringify(appearance.background_image)})` : undefined;
  const backgroundImage = appearance.background_mode === 'gradient' ? `linear-gradient(${appearance.gradient_direction || 'to bottom'}, ${appearance.gradient_color_1 || '#0F172A'}, ${appearance.gradient_color_2 || '#2563EB'})` : image;
  const bodyColor = appearance.body_text_color || appearance.text_color || '#FFFFFF';
  return { backgroundColor: appearance.background_color || '#0F172A', backgroundImage, backgroundPosition: 'center', backgroundSize: 'cover', borderColor: appearance.border_color || '#2563EB', borderWidth: appearance.border_width ?? 1, color: bodyColor, '--microsite-body-color': bodyColor, '--microsite-heading-color': appearance.heading_color || appearance.text_color || '#FFFFFF', '--microsite-link-color': appearance.link_color || bodyColor, '--microsite-link-hover-color': appearance.link_hover_color || appearance.link_color || bodyColor } as CSSProperties;
}

export default function SinglePageClaimedMicroSite({ listing: source, lang = 'en', editorSection, editorPreview = false, initialSection, onPageChange, onEditorSectionChange, onMicroSiteLanguageChange }: { listing: Listing; lang?: string; categoryLinkLang?: string; editorSection?: Key; editorPreview?: boolean; initialSection?: Key; onPageChange?: (section: Key) => void; onEditorSectionChange?: (section: Key) => void; onMicroSiteLanguageChange?: (language: string) => void }) {
  const listing = { ...source, website: trim(source.website) };
  const ui = getMicroSiteUiCopy(lang);
  const labels = Object.fromEntries(MICROSITE_PAGE_REGISTRY.map(({ id, uiKey }) => [id,
    id === 'about' ? trim(listing.section_1_title) || ui.about
      : id === 'what_we_do' ? trim(listing.section_2_title) || ui.whatWeDo
        : id === 'why_choose' ? trim(listing.section_3_title) || ui.whyChoose
          : id === 'videos' ? trim(listing.videos_section_title) || ui.videos
            : id === 'contact' ? ui.utilityContact : ui[uiKey as keyof typeof ui],
  ])) as Record<Key, string>;
  const navigationLabels = Object.fromEntries(MICROSITE_PAGE_REGISTRY.map(({ id, uiKey }) => [
    id,
    id === 'contact' ? ui.utilityContact : ui[uiKey as keyof typeof ui],
  ])) as Record<Key, string>;
  const [requested, setActive] = useState<Key>(initialSection || 'business');
  const [direction, setDirection] = useState<'next' | 'previous'>('next');
  const services = (listing.services || []).filter((item) => trim(item.name)).slice(0, 8);
  const structuredServices = services.length ? services : trim(listing.description_2) ? [{ name: trim(listing.description_2) }] : [];
  const hours = (listing.opening_hours || []).filter((item) => trim(item.day) && trim(item.hours));
  const faqs = (listing.faq_items || []).filter((item) => trim(item.question) && trim(item.answer)).slice(0, 4);
  const galleryImages = (listing.gallery_images || []).map(trim).filter(Boolean).slice(0, 4);
  const publicContactAddress = listing.visibility?.address !== false && listing.visibility?.city !== false && Boolean(trim(listing.address_line1 || listing.address) && trim(listing.city?.localized_name || listing.city?.name));
  const validCanonicalPath = /^\/(?:en|pt|nl|fr|de|es)\/[a-zA-Z0-9/_-]{1,500}$/.test(trim(listing.canonical_path)) && !trim(listing.canonical_path).includes('//') && !trim(listing.canonical_path).includes('..');
  const pageOrder = useMemo(() => normalizeMicrositePageOrder(listing.microsite_page_order || listing.microsite_page_order_default || MICROSITE_SYSTEM_PAGE_ORDER), [listing.microsite_page_order, listing.microsite_page_order_default]);
  const ordered = useCallback((keys: Key[]) => [...keys].sort((a, b) => pageOrder.indexOf(a) - pageOrder.indexOf(b)), [pageOrder]);
  const publicKeys = useMemo(() => resolvePublicMicrositePageIds({
    pageOrder: listing.microsite_page_order || listing.microsite_page_order_default || MICROSITE_SYSTEM_PAGE_ORDER,
    globalAvailability: Object.fromEntries(MICROSITE_PAGE_REGISTRY.map(({ id }) => [id, listing.microsite_defaults?.[id]?.available_to_businesses])),
    sectionEnabled: listing.section_enabled,
    contentAvailable: {
      about: Boolean(trim(listing.description) || trim(listing.about_rich) || (trim(listing.about_image) && listing.about_image_disabled === false)),
      what_we_do: Boolean(structuredServices.length),
      why_choose: Boolean(trim(listing.description_3) || listing.why_choose_items?.some((item) => trim(item.title) || trim(item.description))),
      products: Boolean(listing.products?.some(item => trim(item.name))),
      services: Boolean(listing.microsite_services?.some(item => trim(item.name))),
      videos: Boolean(listing.microsite_videos?.some(v => /^[A-Za-z0-9_-]{11}$/.test(v.youtube_id))),
      photos: Boolean(galleryImages.length),
      hours: Boolean(hours.length),
      faq: Boolean(faqs.length),
      contact: Boolean(trim(listing.phone) || trim(listing.contact_email) || trim(listing.whatsapp_number) || publicContactAddress || (listing.microsite_contact_map_enabled !== false && publicContactAddress) || (listing.microsite_contact_qr_enabled !== false && validCanonicalPath)),
    },
  }), [listing.microsite_page_order, listing.microsite_page_order_default, listing.microsite_defaults, listing.products, listing.microsite_services, listing.microsite_videos, listing.why_choose_items, listing.description, listing.about_rich, listing.about_image, listing.about_image_disabled, listing.description_3, galleryImages.length, listing.contact_email, listing.whatsapp_number, listing.phone, listing.microsite_contact_map_enabled, listing.microsite_contact_qr_enabled, publicContactAddress, validCanonicalPath, listing.section_enabled, structuredServices.length, hours.length, faqs.length]);
  const publicNavigationKeys = publicKeys.filter((key) => key !== 'products' && key !== 'services' && !UTILITY_NAVIGATION_ORDER.includes(key));
  const keys = editorSection || editorPreview ? ordered(MICROSITE_PAGE_REGISTRY.map(page => page.id)) : publicNavigationKeys;
  const nestedWhatWeDoSections = ordered(publicKeys.filter((key): key is 'products' | 'services' => key === 'products' || key === 'services'));
  if (!editorSection && nestedWhatWeDoSections.length && !publicNavigationKeys.includes('what_we_do') && listing.section_enabled?.what_we_do !== false && listing.microsite_defaults?.what_we_do?.available_to_businesses !== false) publicNavigationKeys.push('what_we_do');
  const utilityNavigationKeys = UTILITY_NAVIGATION_ORDER.filter((key) => publicKeys.includes(key));
  if (!editorSection && !editorPreview) keys.push(...utilityNavigationKeys);
  const active = editorSection || (editorPreview && initialSection ? initialSection : keys.includes(requested) ? requested : keys[0] || 'business');
  const renderedKeys = editorSection || editorPreview ? [active] : keys;
  useEffect(() => { if (!initialSection || editorSection) return; setActive(initialSection); }, [initialSection, editorSection]);
  const select = (key: string) => { const next = key as Key; if (!keys.includes(next)) return; setDirection(keys.indexOf(next) >= keys.indexOf(active) ? 'next' : 'previous'); if (editorSection) { onEditorSectionChange?.(next); return; } setActive(next); if (editorPreview) { onPageChange?.(next); return; } window.history.pushState(null, '', `#${next}`); };
  useEffect(() => { if (editorSection || editorPreview) return; const applyHash = () => { const key = window.location.hash.replace('#', '').replace('microsite-', '') as Key; if (keys.includes(key)) setActive(key); }; applyHash(); window.addEventListener('hashchange', applyHash); return () => window.removeEventListener('hashchange', applyHash); }, [keys, editorSection, editorPreview]);
  if (!keys.length) return null;
  const appearance = (key: Key): MicroSiteAppearance => resolvePublishedMicrositeAppearance(listing, key);
  const identity = <div data-microsite-inner-brand className="flex min-w-0 items-center gap-2.5"><div className="h-10 w-10 shrink-0 overflow-hidden rounded-full border-2 border-white bg-white shadow-lg sm:h-12 sm:w-12">{listing.logo_url ? <img src={listing.logo_url} alt="" className="h-full w-full object-contain" /> : <span className="flex h-full items-center justify-center text-lg font-black text-slate-800">{listing.name.slice(0, 1)}</span>}</div><p data-microsite-text-key={editorSection ? 'name' : undefined} tabIndex={editorSection ? 0 : undefined} className="max-w-[18rem] break-words text-base font-black leading-tight sm:text-lg" style={{ color: appearance(active).heading_color }}>{listing.name}</p></div>;
  const sectionContent = (key: Key) => {
    if (key === 'business') {
      const city = listing.visibility?.city === false ? '' : trim(listing.city?.localized_name || listing.city?.name);
      const country = listing.visibility?.country === false ? '' : trim(listing.country?.localized_name || listing.country?.name);
      const shortDescription = shortText(trim(listing.description) || trim(listing.business_type));
      return <div data-microsite-home-content className="mx-auto flex w-full max-w-3xl flex-col items-center gap-3 py-3 text-center sm:gap-4">
        <div data-microsite-home-element="logo" className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-white bg-white shadow-lg sm:h-24 sm:w-24">{listing.logo_url ? <img src={listing.logo_url} alt="" className="h-full w-full object-contain" /> : <span data-microsite-preserve-color className="text-3xl font-black text-slate-800">{listing.name.slice(0, 1)}</span>}</div>
        <h1 data-microsite-home-element="business-name" data-microsite-text-key={editorSection ? 'name' : undefined} className="max-w-full break-words text-2xl font-black sm:text-3xl" style={{ color: appearance('business').heading_color }}>{listing.name}</h1>
        {shortDescription && <p data-microsite-home-element="description" className="max-w-2xl text-base font-semibold leading-6 sm:text-lg" style={{ color: appearance('business').body_text_color || appearance('business').text_color }}>{shortDescription}</p>}
        {(city || country) && <p data-microsite-home-element="location" className="inline-flex flex-wrap items-center justify-center gap-x-2 text-base font-bold sm:text-lg"><MapPin className="h-5 w-5 shrink-0" aria-hidden="true" />{city && <span>{city}</span>}{city && country && <span aria-hidden="true">–</span>}{country && <>{listing.country?.code && <MicroSiteFlag countryCode={listing.country.code} className="h-5 w-8" />}<span>{country}</span></>}</p>}
        {keys.includes('contact') && <button data-microsite-home-element="contact" type="button" onClick={() => select('contact')} className="mt-1 inline-flex min-h-11 items-center justify-center rounded-full px-6 py-2.5 text-sm font-black text-white shadow-lg transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current sm:text-base" style={{ backgroundColor: listing.accent_color || appearance('business').border_color || '#2563EB' }}>{ui.contact}</button>}
      </div>;
    }
    // An optional About image is opt-in.  Keep an explicitly enabled owner
    // choice, but never turn an absent setting into a visible image/default.
    if (key === 'about') return <About editable={Boolean(editorSection)} title={trim(listing.section_1_title) || labels.about} rich={listing.about_rich} value={listing.description} image={listing.about_image && listing.about_image_disabled === false ? listing.about_image : ''} />;
    if ((key === 'products' || key === 'services') && (editorPreview || editorSection)) {
      const items = (key === 'products' ? listing.products : listing.microsite_services) || [];
      return <section data-microsite-content-section={key} data-microsite-subsection={key} className="relative isolate mx-auto w-full max-w-4xl overflow-hidden rounded-xl border p-4 text-left sm:p-6" style={subsectionAppearanceStyle(appearance(key))}><div className="relative z-10"><h2 className="text-3xl font-black">{labels[key]}</h2><div className="mt-4 grid gap-4 text-left sm:grid-cols-2">{items.filter(item => trim(item.name)).map((item, index) => <article key={item.id || `${key}-${index}`} className="rounded-xl border border-current/20 p-4"><h3 className="text-xl font-bold">{trim(item.name)}</h3>{trim(item.description) && <p className="mt-2 whitespace-pre-line leading-7">{trim(item.description)}</p>}</article>)}</div></div></section>;
    }
    if (key === 'what_we_do') return <div className="mx-auto w-full max-w-4xl space-y-5 text-left">
      {(editorPreview || publicKeys.includes('what_we_do')) && <section data-microsite-base-services><h2 data-microsite-text-key={editorSection ? 'section_2_title' : undefined} tabIndex={editorSection ? 0 : undefined} className="text-center text-3xl font-black">{trim(listing.section_2_title) || labels.what_we_do}</h2><ServiceItems items={structuredServices} /></section>}
      {nestedWhatWeDoSections.map((sectionKey) => {
        const sectionAppearance = appearance(sectionKey);
        const items = (sectionKey === 'products' ? listing.products : listing.microsite_services) || [];
        return <section key={sectionKey} data-microsite-subsection={sectionKey} className="relative isolate overflow-hidden rounded-xl border p-4 sm:p-6" style={subsectionAppearanceStyle(sectionAppearance)}>
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0" style={{ backgroundColor: sectionAppearance.overlay_color || '#0F172A', opacity: Math.max(0, Math.min(1, sectionAppearance.overlay_opacity ?? 0.72)) }} />
          <div className="relative z-10"><h2 className="text-center text-2xl font-black">{labels[sectionKey]}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">{items.filter(item => trim(item.name)).map((item, index) => <article key={item.id || `${sectionKey}-${index}`} className="rounded-xl border border-current/20 p-4"><h3 className="text-xl font-bold">{trim(item.name)}</h3>{trim(item.description) && <p className="mt-2 whitespace-pre-line leading-7">{trim(item.description)}</p>}</article>)}</div></div>
        </section>;
      })}
    </div>;
    if (key === 'why_choose') return <><Text title={trim(listing.section_3_title) || labels.why_choose} value={listing.description_3} />{listing.why_choose_items?.map(item => <article key={item.id} className="my-2"><h3 className="font-bold">{item.title}</h3><p>{item.description}</p></article>)}</>;
    if (key === 'videos') return <PublicVideos listing={listing} title={labels.videos} seeMoreLabel={ui.seeMoreVideos} showLessLabel={ui.showLess} previousLabel={ui.previous} nextLabel={ui.next} playVideoLabel={ui.playVideo} businessVideoLabel={ui.businessVideo} />;
    if (key === 'photos') return <>{active !== key && <h2 className="text-3xl font-black">{labels[key]}</h2>}<div className="w-full max-w-4xl"><div className="grid grid-cols-2 gap-4 sm:grid-cols-4">{galleryImages.map((image, index) => <img key={`${image}-${index}`} src={image} alt={`${listing.name} ${index + 1}`} className="aspect-square w-full rounded-2xl object-cover" />)}</div></div></>;
    if (key === 'hours') return <OpeningHoursPublicSection rows={hours} timeZone={listing.microsite_timezone || ''} lang={lang} title={ui.hours} />;
    if (key === 'faq') return <>{active !== key && <h2 className="text-3xl font-black">{labels[key]}</h2>}<div className="w-full max-w-3xl space-y-3 text-left">{faqs.map((item, index) => <div key={`${item.question}-${index}`} className="rounded-2xl border border-current/20 p-4"><p className="font-bold">{item.question}</p><p className="mt-2 text-sm">{item.answer}</p></div>)}</div></>;
    const columns = contactColumns(listing);
    return <div className="w-full space-y-8">
      <div data-contact-grid="contact" className="mx-auto grid w-full max-w-4xl grid-cols-1 gap-6 text-base sm:grid-cols-2 sm:gap-x-10 sm:gap-y-3"><div data-contact-column="left" className="space-y-4">{columns.left}</div><div data-contact-column="right" className="space-y-4">{columns.right}</div></div>
      <ContactResources listing={listing} ui={ui} />
    </div>;
  };
  const pageTitle = active === 'photos' || active === 'faq' || active === 'contact' ? <h2 className="text-3xl font-black" style={{ color: appearance(active).heading_color }}>{active === 'contact' ? ui.contact : labels[active]}</h2> : undefined;
  const languageSelector = !editorSection && listing.site_languages && onMicroSiteLanguageChange ? <MicroSiteLanguageSelector lang={lang} primary={listing.site_languages.primary || (listing.site_languages.legacy_language_unknown ? 'en' : undefined)} ready={listing.site_languages.ready} onChange={onMicroSiteLanguageChange} /> : undefined;
  return <main className="bg-slate-950" data-public-business-renderer="SinglePageClaimedMicroSite"><MicroSiteFrame active={active} sections={keys.map((key) => ({ key, label: navigationLabels[key] }))} appearance={appearance(active)} direction={direction} onSelect={select} identity={identity} languageSelector={languageSelector} pageTitle={pageTitle} navigationLabel={ui.navigation} utilityNavigationLabel={ui.utilityNavigation} mainNavigationLabel={ui.mainNavigation} homepageLayout={active === 'business'} compact={active === 'contact'} website={listing.website} hideSectionNavigation={Boolean(editorSection)}>{renderedKeys.map((key) => <div key={key} hidden={active !== key} aria-hidden={active !== key} data-microsite-content-section={key} className="w-full min-w-0">{sectionContent(key)}</div>)}</MicroSiteFrame></main>;
}

function ContactResources({ listing, ui }: { listing: Listing; ui: ReturnType<typeof getMicroSiteUiCopy> }) {
  const [mapConsented, setMapConsented] = useState(false);
  useEffect(() => {
    const syncConsent = () => {
      try { setMapConsented(hasGoogleMapsEmbedConsent(window.localStorage)); }
      catch { setMapConsented(false); }
    };
    syncConsent();
    window.addEventListener('storage', syncConsent);
    return () => window.removeEventListener('storage', syncConsent);
  }, []);
  const addressVisible = listing.visibility?.address !== false && listing.visibility?.city !== false;
  const street = trim(listing.address_line1 || listing.address);
  const city = listing.visibility?.city === false ? '' : trim(listing.city?.localized_name || listing.city?.name);
  const postcode = trim(listing.postal_code);
  const country = listing.visibility?.country === false ? '' : trim(listing.country?.localized_name || listing.country?.name);
  const publicAddress = addressVisible && street && city ? [street, postcode, city, country].filter(Boolean).join(', ') : '';
  const path = trim(listing.canonical_path);
  const canonicalPath = /^\/(?:en|pt|nl|fr|de|es)\/[a-zA-Z0-9/_-]{1,500}$/.test(path) && !path.includes('//') && !path.includes('..') ? path : '';
  const mapSrc = publicAddress ? `https://maps.google.com/maps?q=${encodeURIComponent(publicAddress)}&output=embed` : '';
  // Keep the QR image URL identical in server and browser markup. Next's
  // same-origin /api rewrite forwards this request to the backend.
  const qrEndpoint = canonicalPath ? `/api/microsite/qr-code/?path=${encodeURIComponent(canonicalPath)}` : '';
  const map = listing.microsite_contact_map_enabled !== false && publicAddress ? <section key="map" data-microsite-contact-map className="min-w-0 text-center">
    <h3 className="mb-3 text-xl font-bold">{ui.mapTitle}</h3>
    {mapConsented
      ? <iframe title={`${ui.mapTitle}: ${listing.name}`} src={mapSrc} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" className="h-72 w-full rounded-xl border-0" allowFullScreen />
      : <div className="flex min-h-72 flex-col items-center justify-center gap-3 rounded-xl border border-current/20 bg-black/10 p-5"><p className="max-w-md text-sm">{ui.mapConsent}</p><button type="button" onClick={() => { try { grantGoogleMapsEmbedConsent(window.localStorage); } catch { /* Consent remains scoped to this page when storage is blocked. */ } setMapConsented(true); }} className="min-h-11 rounded-full border border-current/40 bg-black/20 px-5 py-2 font-bold hover:bg-black/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current">{ui.loadMap}</button></div>}
  </section> : null;
  const visitLabel = ui.visitBusiness.replace('{name}', listing.name);
  const qr = listing.microsite_contact_qr_enabled !== false && qrEndpoint ? <section key="qr" data-microsite-contact-qr className="flex min-w-0 flex-col items-center text-center">
    <h3 className="mb-3 text-xl font-bold">{visitLabel}</h3>
    <img src={qrEndpoint} alt={`${visitLabel} QR code`} width="320" height="320" loading="lazy" className="h-64 w-64 max-w-full rounded-lg bg-white p-2" />
    {listing.is_owner_preview && <div className="mt-3 flex flex-wrap justify-center gap-2"><a href={`${qrEndpoint}&format=png`} download="listacrosseu-microsite-qr.png" className="min-h-10 rounded border border-current/40 px-3 py-2 text-sm font-bold">{ui.downloadQrPng}</a><a href={`${qrEndpoint}&format=svg`} download="listacrosseu-microsite-qr.svg" className="min-h-10 rounded border border-current/40 px-3 py-2 text-sm font-bold">{ui.downloadQrSvg}</a></div>}
  </section> : null;
  const blocks = [map, qr].filter(Boolean);
  if (!blocks.length) return null;
  return <div data-microsite-contact-resources className={`mx-auto grid w-full max-w-4xl grid-cols-1 items-start gap-6 sm:gap-8 ${blocks.length === 1 ? 'sm:grid-cols-1 sm:max-w-2xl' : 'sm:grid-cols-2'}`}>{blocks}</div>;
}

function PublicVideos({ listing, title, seeMoreLabel, showLessLabel, previousLabel, nextLabel, playVideoLabel, businessVideoLabel }: { listing: Listing; title: string; seeMoreLabel: string; showLessLabel: string; previousLabel: string; nextLabel: string; playVideoLabel: string; businessVideoLabel: string }) {
  const videos = (listing.microsite_videos || []).filter(v => /^[A-Za-z0-9_-]{11}$/.test(v.youtube_id)).slice(0, 12);
  const [selected, setSelected] = useState('');
  const [playing, setPlaying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const carouselRef = useRef<HTMLDivElement>(null);
  const active = videos.find(v => v.id === selected) || videos.find(v => v.id === listing.microsite_featured_video_id) || videos[0];
  if (!active) return null;
  const label = active.title || active.original_title || businessVideoLabel;
  const additionalVideos = videos.filter(video => video.id !== active.id);
  const scrollCarousel = (direction: 'previous' | 'next') => carouselRef.current?.scrollBy({ left: (direction === 'next' ? 1 : -1) * Math.max(carouselRef.current.clientWidth * 0.8, 180), behavior: 'smooth' });
  return <section className="w-full max-w-4xl"><h2 className="text-3xl font-black">{title}</h2>
    <div className="mx-auto my-4 aspect-video max-w-xl overflow-hidden rounded-xl bg-black">{playing
      ? <iframe title={label} src={`https://www.youtube-nocookie.com/embed/${active.youtube_id}?autoplay=1`} allow="autoplay; encrypted-media" allowFullScreen className="h-full w-full" />
      : <button type="button" aria-label={`${playVideoLabel}: ${label}`} className="relative h-full w-full" onClick={() => setPlaying(true)}><img src={`https://i.ytimg.com/vi/${active.youtube_id}/hqdefault.jpg`} alt="" loading="lazy" className="h-full w-full object-cover" /><span className="absolute inset-x-0 bottom-0 bg-black/70 p-2">{playVideoLabel}</span></button>}</div>
    <h3 className="font-bold">{label}</h3>
    {videos.length > 1 && <button type="button" aria-expanded={expanded} aria-controls="microsite-video-carousel" onClick={() => setExpanded(value => !value)} className="mx-auto mt-3 inline-flex min-h-11 items-center justify-center rounded-full border border-current/50 bg-white/10 px-5 py-2 text-sm font-bold hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current">{expanded ? showLessLabel : seeMoreLabel}</button>}
    {expanded && additionalVideos.length > 0 && <div id="microsite-video-carousel" className="my-3 flex min-w-0 items-center gap-2">
      <button type="button" aria-label={previousLabel} onClick={() => scrollCarousel('previous')} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-current/40 bg-black/20 hover:bg-black/35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"><ChevronLeft className="h-5 w-5" aria-hidden="true" /></button>
      <div ref={carouselRef} className="microsite-video-carousel flex min-w-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth py-1" aria-label={seeMoreLabel}>
        {additionalVideos.map((video, index) => <button key={video.id} type="button" aria-pressed={false} onClick={() => { setSelected(video.id); setPlaying(false); }} className="w-36 shrink-0 snap-start overflow-hidden rounded-lg border border-current/30 bg-black/20 text-left hover:bg-black/35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current sm:w-44"><img src={`https://i.ytimg.com/vi/${video.youtube_id}/hqdefault.jpg`} alt="" loading="lazy" className="aspect-video w-full object-cover" /><span className="block truncate px-2 py-2 text-sm font-semibold">{video.title || video.original_title || 'Video ' + (index + 1)}</span></button>)}
      </div>
      <button type="button" aria-label={nextLabel} onClick={() => scrollCarousel('next')} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-current/40 bg-black/20 hover:bg-black/35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"><ChevronRight className="h-5 w-5" aria-hidden="true" /></button>
    </div>}
    <p className="mt-3">{active.description || ''}</p>
    {listing.youtube_channel_url?.startsWith('https://www.youtube.com/') && <a href={listing.youtube_channel_url} className="mt-4 inline-block underline">YouTube channel</a>}
  </section>;
}

function contactColumns(listing: Listing): { left: ReactNode[]; right: ReactNode[] } {
  const left: ReactNode[] = [];
  const right: ReactNode[] = [];
  const address = trim(listing.address_line1 || listing.address);
  const city = trim(listing.city?.localized_name || listing.city?.name);
  const postalCity = [trim(listing.postal_code), city].filter(Boolean).join(', ');
  const country = trim(listing.country?.localized_name || listing.country?.name);
  if (address) left.push(<ContactRow key="address" icon={<MapPin className="h-5 w-5 shrink-0 text-white/90" aria-hidden="true" />} value={address} />);
  if (postalCity) left.push(<ContactRow key="postal-city" icon={<MapPin className="h-5 w-5 shrink-0 text-white/90" aria-hidden="true" />} value={postalCity} />);
  if (country) left.push(<ContactRow key="country" icon={<MicroSiteFlag countryCode={listing.country?.code} className="h-5 w-8 shrink-0" />} value={country} />);
  if (trim(listing.contact_email)) right.push(<ContactRow key="email" icon={<Mail className="h-5 w-5 shrink-0 text-white/90" aria-hidden="true" />} value={trim(listing.contact_email)} href={`mailto:${trim(listing.contact_email)}`} />);
  if (trim(listing.whatsapp_number)) right.push(<ContactRow key="whatsapp" icon={<MessageCircle className="h-5 w-5 shrink-0 text-white/90" />} value={trim(listing.whatsapp_number)} href={`https://wa.me/${phoneDigits(listing.whatsapp_number)}`} external />);
  if (trim(listing.phone)) right.push(<ContactRow key="phone" icon={<Phone className="h-5 w-5 shrink-0 text-white/90" aria-hidden="true" />} value={trim(listing.phone)} href={`tel:${telHref(listing.phone)}`} />);
  return { left, right };
}

function ContactRow({ icon, value, href, external }: { icon: ReactNode; value: string; href?: string; external?: boolean }) {
  const content = <>{icon}<span className="break-words">{value}</span></>;
  return href ? <a href={href} target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined} className="flex items-start gap-3 underline decoration-current/50 underline-offset-4 hover:decoration-current">{content}</a> : <div className="flex items-start gap-3">{content}</div>;
}

function OpeningHoursPublicSection({ rows, timeZone, lang, title }: { rows: Hours[]; timeZone: string; lang: string; title: string }) {
  const [now, setNow] = useState<Date | null>(null);
  const copy = getOpeningHoursCopy(lang);
  useEffect(() => {
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const status = now && timeZone ? resolveMicroSiteOpeningStatus(rows, timeZone, now) : 'unknown';
  const statusLabel = status === 'open' ? copy.openNow : status === 'closed' ? copy.closedNow : status === 'missing' ? copy.hoursMissing : '';
  return <>
    <h2 className="w-full min-w-0 text-3xl font-black">{title}</h2>
    {statusLabel && <p data-opening-hours-status={status} aria-live="polite" className={`mt-3 inline-flex rounded-full px-3 py-1 text-sm font-bold ${status === 'open' ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-800'}`}>{statusLabel}</p>}
    <div className="mt-8 grid w-full min-w-0 max-w-xl grid-cols-2 gap-3 text-left">{rows.map((item, index) => <div key={`${item.day}-${index}`} className="contents"><strong className="min-w-0 [overflow-wrap:anywhere]">{localizeMicroSiteWeekday(item.day || '', lang)}</strong><span className="min-w-0 [overflow-wrap:anywhere]">{localizeMicroSiteHours(item.hours || '', lang)}</span></div>)}</div>
  </>;
}

function Text({ title, value }: { title: string; value?: string }) { return <div className="max-w-3xl"><h2 className="text-3xl font-black">{title}</h2><p className="mt-6 text-lg leading-8">{trim(value).slice(0, 350)}</p></div>; }
function About({ title, value, rich, image, editable }: { editable?: boolean; title: string; value?: string; rich?: string; image: string }) { return <div className="w-full max-w-4xl"><h2 data-microsite-text-key={editable ? 'section_1_title' : undefined} tabIndex={editable ? 0 : undefined} className="text-3xl font-black">{title}</h2>{image ? <div className="mt-5 flex flex-col items-center gap-6 md:flex-row md:items-center"><img src={image} alt="" className="aspect-[4/3] w-full max-w-sm rounded-2xl object-cover shadow-lg md:w-2/5" /><div className="max-w-2xl text-left text-lg leading-8 md:w-3/5" data-microsite-text-key={editable ? 'description' : undefined} tabIndex={editable ? 0 : undefined}>{rich ? <div dangerouslySetInnerHTML={{ __html: rich }} /> : trim(value).slice(0, 350)}</div></div> : <div className="mx-auto mt-6 max-w-3xl text-center text-lg leading-8" data-microsite-text-key={editable ? 'description' : undefined} tabIndex={editable ? 0 : undefined}>{rich ? <div dangerouslySetInnerHTML={{ __html: rich }} /> : trim(value).slice(0, 350)}</div>}</div>; }
function ServiceItems({ items }: { items: Service[] }) { return <div className="mx-auto mt-6 grid w-full max-w-4xl gap-x-8 gap-y-3 sm:grid-cols-2">{items.map((item, index) => <div key={`${item.name}-${index}`} className="flex items-start gap-3 text-left"><span aria-hidden="true" className="mt-1 text-lg font-black">✓</span><div><p className="font-black">{item.name}</p>{trim(item.description) && <p className="mt-1 text-sm">{item.description}</p>}</div></div>)}</div>; }
