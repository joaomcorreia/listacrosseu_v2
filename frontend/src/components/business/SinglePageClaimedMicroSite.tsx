'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import MicroSiteFrame, { type MicroSiteAppearance } from './MicroSiteFrame';
import { normalizeSpokenLanguages, spokenLanguageDetails, spokenLanguageName } from '@/lib/spokenLanguages';
import { getMicroSiteUiCopy } from '@/i18n/translations';
import type { ClaimedListingViewData } from './ClaimedListingRenderer';
import MicroSiteFlag from './MicroSiteFlag';
import { ChevronLeft, ChevronRight, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { resolvePublishedMicrositeAppearance } from '@/lib/micrositeAppearance';
import { MICROSITE_PAGE_REGISTRY, MICROSITE_SYSTEM_PAGE_ORDER, normalizeMicrositePageOrder, resolvePublicMicrositePageIds, type RegisteredMicrositePageId } from '@/lib/microsite-page-order';
import MicroSiteLanguageSelector from './MicroSiteLanguageSelector';
import Link from 'next/link';
import { localizedCategoryPath } from '@/lib/localized-routes';

type Key = RegisteredMicrositePageId;
type Service = { name?: string; description?: string };
type CatalogCard = { id?: string; name?: string; description?: string };
type Hours = { day?: string; hours?: string };
type Faq = { question?: string; answer?: string };
type Listing = import('@/lib/micrositeVideos').MicroSiteExtras & ClaimedListingViewData & { services?: Service[]; products?: CatalogCard[]; microsite_services?: CatalogCard[]; opening_hours?: Hours[]; faq_items?: Faq[]; section_enabled?: Record<string, boolean>; microsite_backgrounds?: Record<string, string>; microsite_appearance?: Record<string, MicroSiteAppearance>; about_image?: string; about_image_disabled?: boolean; site_languages?: { primary?: string; ready?: string[] }; localized_paths?: Record<string, string> };

const trim = (value?: string) => String(value || '').trim();
const categoryPills = ['bg-blue-600 text-white', 'bg-orange-600 text-white', 'bg-emerald-600 text-white'];
const phoneDigits = (value?: string) => trim(value).replace(/\D/g, '');
const telHref = (value?: string) => { const raw = trim(value); return raw ? (raw.startsWith('+') ? `+${phoneDigits(raw)}` : phoneDigits(raw)) : ''; };

export default function SinglePageClaimedMicroSite({ listing: source, lang = 'en', categoryLinkLang = lang, editorSection, onEditorSectionChange, onMicroSiteLanguageChange }: { listing: Listing; lang?: string; categoryLinkLang?: string; editorSection?: Key; onEditorSectionChange?: (section: Key) => void; onMicroSiteLanguageChange?: (language: string) => void }) {
  const listing = { ...source, website: trim(source.website) };
  const ui = getMicroSiteUiCopy(lang);
  const labels = Object.fromEntries(MICROSITE_PAGE_REGISTRY.map(({ id, uiKey }) => [id, id === 'videos' ? listing.videos_section_title?.trim() || 'Videos' : ui[uiKey as keyof typeof ui]])) as Record<Key, string>;
  const [requested, setActive] = useState<Key>('business');
  const [direction, setDirection] = useState<'next' | 'previous'>('next');
  const services = (listing.services || []).filter((item) => trim(item.name)).slice(0, 8);
  const structuredServices = services.length ? services : trim(listing.description_2) ? [{ name: trim(listing.description_2) }] : [];
  const hours = (listing.opening_hours || []).filter((item) => trim(item.day) && trim(item.hours));
  const faqs = (listing.faq_items || []).filter((item) => trim(item.question) && trim(item.answer)).slice(0, 4);
  const galleryImages = (listing.gallery_images || []).map(trim).filter(Boolean).slice(0, 4);
  const languages = normalizeSpokenLanguages(listing.languages);
  const pageOrder = useMemo(() => normalizeMicrositePageOrder(listing.microsite_page_order || listing.microsite_page_order_default || MICROSITE_SYSTEM_PAGE_ORDER), [listing.microsite_page_order, listing.microsite_page_order_default]);
  const ordered = useCallback((keys: Key[]) => [...keys].sort((a, b) => pageOrder.indexOf(a) - pageOrder.indexOf(b)), [pageOrder]);
  const publicKeys = useMemo(() => resolvePublicMicrositePageIds({
    pageOrder: listing.microsite_page_order || listing.microsite_page_order_default || MICROSITE_SYSTEM_PAGE_ORDER,
    globalAvailability: Object.fromEntries(MICROSITE_PAGE_REGISTRY.map(({ id }) => [id, listing.microsite_defaults?.[id]?.available_to_businesses])),
    sectionEnabled: listing.section_enabled,
    contentAvailable: {
      about: Boolean(trim(listing.description)),
      what_we_do: Boolean(structuredServices.length),
      why_choose: Boolean(trim(listing.description_3) || listing.why_choose_items?.length),
      products: Boolean(listing.products?.some(item => trim(item.name))),
      services: Boolean(listing.microsite_services?.some(item => trim(item.name))),
      videos: Boolean(listing.microsite_videos?.some(v => /^[A-Za-z0-9_-]{11}$/.test(v.youtube_id))),
      photos: Boolean(galleryImages.length),
      hours: Boolean(hours.length),
      faq: Boolean(faqs.length),
      contact: Boolean(trim(listing.phone) || trim(listing.contact_email) || trim(listing.website) || trim(listing.address_line1 || listing.address)),
    },
  }), [listing.microsite_page_order, listing.microsite_page_order_default, listing.microsite_defaults, listing.products, listing.microsite_services, listing.microsite_videos, listing.why_choose_items, listing.description, listing.description_3, galleryImages.length, listing.address, listing.address_line1, listing.contact_email, listing.phone, listing.section_enabled, listing.website, structuredServices.length, hours.length, faqs.length]);
  const keys = editorSection ? ordered(MICROSITE_PAGE_REGISTRY.map(page => page.id)) : publicKeys;
  const active = editorSection || (keys.includes(requested) ? requested : keys[0] || 'business');
  const select = (key: string) => { const next = key as Key; if (!keys.includes(next)) return; setDirection(keys.indexOf(next) >= keys.indexOf(active) ? 'next' : 'previous'); if (editorSection) { onEditorSectionChange?.(next); return; } setActive(next); window.history.pushState(null, '', `#${next}`); };
  useEffect(() => { if (editorSection) return; const applyHash = () => { const key = window.location.hash.replace('#', '').replace('microsite-', '') as Key; if (keys.includes(key)) setActive(key); }; applyHash(); window.addEventListener('hashchange', applyHash); return () => window.removeEventListener('hashchange', applyHash); }, [keys, editorSection]);
  if (!keys.length) return null;
  const appearance = (key: Key): MicroSiteAppearance => resolvePublishedMicrositeAppearance(listing, key);
  const identitySize = active === 'business' || active === 'contact' ? 'h-20 w-20 sm:h-24 sm:w-24' : 'h-14 w-14';
  const identity = <div className="mx-auto flex min-w-0 flex-col items-center"><div className={`${identitySize} overflow-hidden rounded-full border-2 border-white bg-white shadow-lg`}>{listing.logo_url ? <img src={listing.logo_url} alt="" className="h-full w-full object-contain" /> : <span className="flex h-full items-center justify-center text-xl font-black text-slate-800">{listing.name.slice(0, 1)}</span>}</div><p data-microsite-text-key={editorSection ? 'name' : undefined} tabIndex={editorSection ? 0 : undefined} className="mt-1 max-w-full truncate text-base font-black sm:text-lg" style={{ color: appearance(active).heading_color }}>{listing.name}</p></div>;
  const sectionContent = (key: Key) => {
    if (key === 'business') {
      const categories = [listing.category, ...(listing.additional_categories || [])].filter(Boolean).slice(0, 6);
      const city = '';
      const country = '';
      return <div className="w-full max-w-3xl"><div className="flex flex-wrap justify-center gap-2">{categories.map((item, index) => {
        const eligible = !editorSection && item?.id && item.slug && item.is_public === true && item.visibility_mode === 'normal' && item.directory_link_eligible === true && item.slug !== 'uncategorized';
        const className = `rounded-full px-4 py-2 text-sm font-bold ${categoryPills[index] || categoryPills[0]}`;
        const label = item?.localized_name || item?.name;
        return eligible
          ? <Link key={`${item.id}-${index}`} href={localizedCategoryPath(categoryLinkLang, item.localized_slug || item.slug!)} className={className}>{label}</Link>
          : <span key={`${item?.id || item?.name || 'category'}-${index}`} className={className}>{label}</span>;
      })}</div>{trim(listing.business_type) && <p className="mt-4 text-lg font-semibold text-white/85">{listing.business_type}</p>}<BusinessInformationBlock listing={listing} languages={languages} ui={ui} /><p className="mt-6 text-lg font-bold">{city}{country && <>{city ? ' · ' : ''}{listing.country?.code && <MicroSiteFlag countryCode={listing.country.code} className="mr-2 h-5 w-8 align-middle" />}{country}</>}</p></div>;
    }
    // An optional About image is opt-in.  Keep an explicitly enabled owner
    // choice, but never turn an absent setting into a visible image/default.
    if (key === 'about') return <About editable={Boolean(editorSection)} title={trim(listing.section_1_title) || labels.about} rich={listing.about_rich} value={listing.description} image={listing.about_image && listing.about_image_disabled === false ? listing.about_image : ''} />;
    if (key === 'what_we_do') return <div className="w-full"><h2 data-microsite-text-key={editorSection ? 'section_2_title' : undefined} tabIndex={editorSection ? 0 : undefined} className="text-3xl font-black">{trim(listing.section_2_title) || labels.what_we_do}</h2><ServiceItems items={structuredServices} /></div>;
    if (key === 'products' || key === 'services') {
      const items = (key === 'products' ? listing.products : listing.microsite_services) || [];
      return <div className="w-full max-w-4xl"><h2 className="text-3xl font-black">{labels[key]}</h2><div className="mt-6 grid gap-4 text-left sm:grid-cols-2">{items.filter(item => trim(item.name)).map((item, index) => <article key={item.id || `${key}-${index}`} className="rounded-xl border border-current/20 bg-white/10 p-4"><h3 className="text-xl font-bold">{trim(item.name)}</h3>{trim(item.description) && <p className="mt-2 whitespace-pre-line leading-7">{trim(item.description)}</p>}</article>)}</div></div>;
    }
    if (key === 'why_choose') return <><Text title={trim(listing.section_3_title) || labels.why_choose} value={listing.description_3} />{listing.why_choose_items?.map(item => <article key={item.id} className="my-2"><h3 className="font-bold">{item.title}</h3><p>{item.description}</p></article>)}</>;
    if (key === 'videos') return <PublicVideos listing={listing} title={labels.videos} seeMoreLabel={ui.seeMoreVideos} showLessLabel={ui.showLess} previousLabel={ui.previous} nextLabel={ui.next} />;
    if (key === 'photos') return <>{active !== key && <h2 className="text-3xl font-black">{labels[key]}</h2>}<div className="w-full max-w-4xl"><div className="grid grid-cols-2 gap-4 sm:grid-cols-4">{galleryImages.map((image, index) => <img key={`${image}-${index}`} src={image} alt={`${listing.name} ${index + 1}`} className="aspect-square w-full rounded-2xl object-cover" />)}</div></div></>;
    if (key === 'hours') return <><h2 className="text-3xl font-black">{ui.hours}</h2><div className="mt-8 grid w-full max-w-xl grid-cols-2 gap-3 text-left">{hours.map((item, index) => <div key={`${item.day}-${index}`} className="contents"><strong>{item.day}</strong><span>{item.hours}</span></div>)}</div></>;
    if (key === 'faq') return <>{active !== key && <h2 className="text-3xl font-black">{labels[key]}</h2>}<div className="w-full max-w-3xl space-y-3 text-left">{faqs.map((item, index) => <div key={`${item.question}-${index}`} className="rounded-2xl bg-white/15 p-4"><p className="font-bold">{item.question}</p><p className="mt-2 text-sm text-white/85">{item.answer}</p></div>)}</div></>;
    const columns = contactColumns(listing);
    return <>{active !== key && <h2 className="text-3xl font-black">{labels[key]}</h2>}<div data-contact-grid="contact" className="grid w-full max-w-4xl grid-cols-1 gap-6 text-base sm:grid-cols-2 sm:gap-x-10 sm:gap-y-3"><div data-contact-column="left" className="space-y-4">{columns.left}</div><div data-contact-column="right" className="space-y-4">{columns.right}</div></div></>;
  };
  const pageTitle = active === 'photos' || active === 'faq' || active === 'contact' ? <h2 className="text-3xl font-black" style={{ color: appearance(active).heading_color }}>{labels[active]}</h2> : undefined;
  const languageSelector = !editorSection && listing.site_languages && onMicroSiteLanguageChange ? <MicroSiteLanguageSelector lang={lang} primary={listing.site_languages.primary || (listing.site_languages.legacy_language_unknown ? 'en' : undefined)} ready={listing.site_languages.ready} onChange={onMicroSiteLanguageChange} /> : undefined;
  return <main className="bg-slate-950" data-public-business-renderer="SinglePageClaimedMicroSite"><MicroSiteFrame active={active} sections={keys.map((key) => ({ key, label: labels[key] }))} appearance={appearance(active)} direction={direction} onSelect={select} identity={identity} languageSelector={languageSelector} pageTitle={pageTitle} navigationLabel={ui.navigation} compact={active === 'contact'} identityClassName={active === 'business' ? 'pt-10' : undefined} website={listing.website}>{keys.map((key) => <div key={key} hidden={active !== key} aria-hidden={active !== key} data-microsite-content-section={key} className="w-full min-w-0">{sectionContent(key)}</div>)}</MicroSiteFrame></main>;
}

function PublicVideos({ listing, title, seeMoreLabel, showLessLabel, previousLabel, nextLabel }: { listing: Listing; title: string; seeMoreLabel: string; showLessLabel: string; previousLabel: string; nextLabel: string }) {
  const videos = (listing.microsite_videos || []).filter(v => /^[A-Za-z0-9_-]{11}$/.test(v.youtube_id)).slice(0, 12);
  const [selected, setSelected] = useState('');
  const [playing, setPlaying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const carouselRef = useRef<HTMLDivElement>(null);
  const active = videos.find(v => v.id === selected) || videos.find(v => v.id === listing.microsite_featured_video_id) || videos[0];
  if (!active) return null;
  const label = active.title || active.original_title || 'Business video';
  const additionalVideos = videos.filter(video => video.id !== active.id);
  const scrollCarousel = (direction: 'previous' | 'next') => carouselRef.current?.scrollBy({ left: (direction === 'next' ? 1 : -1) * Math.max(carouselRef.current.clientWidth * 0.8, 180), behavior: 'smooth' });
  return <section className="w-full max-w-4xl"><h2 className="text-3xl font-black">{title}</h2>
    <div className="mx-auto my-4 aspect-video max-w-xl overflow-hidden rounded-xl bg-black">{playing
      ? <iframe title={label} src={`https://www.youtube-nocookie.com/embed/${active.youtube_id}?autoplay=1`} allow="autoplay; encrypted-media" allowFullScreen className="h-full w-full" />
      : <button type="button" aria-label={`Play ${label}`} className="relative h-full w-full" onClick={() => setPlaying(true)}><img src={`https://i.ytimg.com/vi/${active.youtube_id}/hqdefault.jpg`} alt="" loading="lazy" className="h-full w-full object-cover" /><span className="absolute inset-x-0 bottom-0 bg-black/70 p-2">Play video</span></button>}</div>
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

function BusinessInformationBlock({ listing, languages, ui }: { listing: Listing; languages: string[]; ui: ReturnType<typeof getMicroSiteUiCopy> }) {
  const left: ReactNode[] = [];
  const right: ReactNode[] = [];
  const address = trim(listing.address_line1 || listing.address);
  const city = trim(listing.city?.localized_name || listing.city?.name);
  const postalCity = [trim(listing.postal_code), city].filter(Boolean).join(' ');
  const country = trim(listing.country?.localized_name || listing.country?.name);
  if (address) left.push(<ContactRow key="address" icon={<MapPin className="h-5 w-5 shrink-0 text-white/90" aria-hidden="true" />} value={address} />);
  if (postalCity) left.push(<ContactRow key="postal-city" icon={<MapPin className="h-5 w-5 shrink-0 text-white/90" aria-hidden="true" />} value={postalCity} />);
  if (country) left.push(<ContactRow key="country" icon={<MicroSiteFlag countryCode={listing.country?.code} className="h-5 w-8 shrink-0" />} value={country} />);
  if (trim(listing.contact_email)) right.push(<ContactRow key="email" icon={<Mail className="h-5 w-5 shrink-0 text-white/90" aria-hidden="true" />} value={trim(listing.contact_email)} href={`mailto:${trim(listing.contact_email)}`} />);
  if (trim(listing.whatsapp_number)) right.push(<ContactRow key="whatsapp" icon={<MessageCircle className="h-5 w-5 shrink-0 text-white/90" />} value="WhatsApp" href={`https://wa.me/${phoneDigits(listing.whatsapp_number)}`} external />);
  if (trim(listing.phone)) right.push(<ContactRow key="phone" icon={<Phone className="h-5 w-5 shrink-0 text-white/90" aria-hidden="true" />} value={trim(listing.phone)} href={`tel:${telHref(listing.phone)}`} />);
  return (left.length > 0 || right.length > 0) ? <><div data-contact-grid="business" className="mx-auto mt-6 grid w-full max-w-4xl grid-cols-1 gap-6 rounded-2xl border border-white/20 bg-white/10 p-4 text-left text-base backdrop-blur-sm sm:grid-cols-2 sm:gap-x-10"><div data-contact-column="left" className="space-y-4">{left}</div><div data-contact-column="right" className="space-y-4">{right}</div></div>{languages.length > 0 && <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-left text-base" aria-label={ui.languagesSpoken}><span className="mr-1 font-bold">{ui.languagesSpoken}:</span>{languages.map((code) => { const details = spokenLanguageDetails(code); const label = spokenLanguageName(code); return <span key={code} title={label} aria-label={label} className="inline-flex items-center gap-2 rounded border border-white/30 bg-white/10 px-2 py-1 text-sm">{details?.flagCountryCode ? <MicroSiteFlag countryCode={details.flagCountryCode} className="h-4 w-6" /> : null}<span>{label}</span></span>; })}</div>}</> : null;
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
  return href ? <a href={href} target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined} className="flex items-start gap-3 underline decoration-white/40 underline-offset-4 hover:decoration-white">{content}</a> : <div className="flex items-start gap-3">{content}</div>;
}

function Text({ title, value }: { title: string; value?: string }) { return <div className="max-w-3xl"><h2 className="text-3xl font-black">{title}</h2><p className="mt-6 text-lg leading-8 text-white/90">{trim(value).slice(0, 350)}</p></div>; }
function About({ title, value, rich, image, editable }: { editable?: boolean; title: string; value?: string; rich?: string; image: string }) { return <div className="w-full max-w-4xl"><h2 data-microsite-text-key={editable ? 'section_1_title' : undefined} tabIndex={editable ? 0 : undefined} className="text-3xl font-black">{title}</h2>{image ? <div className="mt-5 flex flex-col items-center gap-6 md:flex-row md:items-center"><img src={image} alt="" className="aspect-[4/3] w-full max-w-sm rounded-2xl object-cover shadow-lg md:w-2/5" /><div className="max-w-2xl text-left text-lg leading-8 text-white/90 md:w-3/5" data-microsite-text-key={editable ? 'description' : undefined} tabIndex={editable ? 0 : undefined}>{rich ? <div dangerouslySetInnerHTML={{ __html: rich }} /> : trim(value).slice(0, 350)}</div></div> : <div className="mx-auto mt-6 max-w-3xl text-center text-lg leading-8 text-white/90" data-microsite-text-key={editable ? 'description' : undefined} tabIndex={editable ? 0 : undefined}>{rich ? <div dangerouslySetInnerHTML={{ __html: rich }} /> : trim(value).slice(0, 350)}</div>}</div>; }
function ServiceItems({ items }: { items: Service[] }) { return <div className="mx-auto mt-6 grid w-full max-w-4xl gap-x-8 gap-y-3 sm:grid-cols-2">{items.map((item, index) => <div key={`${item.name}-${index}`} className="flex items-start gap-3 text-left"><span aria-hidden="true" className="mt-1 text-lg font-black">✓</span><div><p className="font-black">{item.name}</p>{trim(item.description) && <p className="mt-1 text-sm text-white/85">{item.description}</p>}</div></div>)}</div>; }
