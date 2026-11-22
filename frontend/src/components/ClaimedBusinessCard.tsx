'use client';

import { useEffect, useState } from 'react';
import { BriefcaseBusiness, Globe, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import Link from '@/components/NavigationLink';
import { getBusinessCanonicalPath } from '@/lib/businessUrls';
import { normalizeLang } from '@/lib/lang';
import type { BusinessCardData as Business } from '@/lib/api/listings';
import UserSuppliedLink from '@/components/UserSuppliedLink';
import CardImage, { useCardInView } from '@/components/CardImage';
import { resolvePublishedMicrositeAppearance } from '@/lib/micrositeAppearance';

type Props = { business: Business; lang: string; previewSide?: 'front' | 'back' };
const copy: Record<string, { visit: string; unavailable: string }> = { en: { visit: 'Visit MicroSite', unavailable: 'MicroSite unavailable' }, pt: { visit: 'Visitar MicroSite', unavailable: 'MicroSite indisponivel' }, nl: { visit: 'Bezoek MicroSite', unavailable: 'MicroSite niet beschikbaar' }, fr: { visit: 'Visiter le MicroSite', unavailable: 'MicroSite indisponible' }, de: { visit: 'MicroSite besuchen', unavailable: 'MicroSite nicht verfugbar' }, es: { visit: 'Visitar MicroSite', unavailable: 'MicroSite no disponible' } };
const validColor = (value: string | undefined, fallback: string) => /^#[0-9a-f]{6}$/i.test(value || '') ? value! : fallback;
const cleanWebsite = (value?: string) => String(value || '').trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
const phoneDigits = (value?: string) => String(value || '').replace(/\D/g, '');
const labelShadow = { textShadow: '0 1px 2px rgba(0, 0, 0, 0.72)' };

export default function ClaimedBusinessCard({ business, lang, previewSide }: Props) {
  const {ref, visible} = useCardInView();
  const locale = normalizeLang(lang); const labels = copy[locale] || copy.en;
  const [flipped, setFlipped] = useState(false); const [canHover, setCanHover] = useState(false);
  useEffect(() => { const media = window.matchMedia('(hover: hover) and (pointer: fine)'); const update = () => setCanHover(media.matches); update(); media.addEventListener?.('change', update); return () => media.removeEventListener?.('change', update); }, []);
  if (previewSide === 'back') return null;
  const logo = business.logo_url || business.image_url || ''; const category = business.category?.localized_name || business.category?.name || ''; const location = [business.city?.localized_name || business.city?.name, business.country?.localized_name || business.country?.name].filter(Boolean).join(', ');
  const accent = validColor(business.accent_color, '#2563EB'); const fallbackBackground = '#0F172A'; const text = validColor(business.card_text_color, '#FFFFFF');
  const cardStyle = (section: 'business' | 'contact', fallbackColor = fallbackBackground) => {
    const selected = business.card_appearance?.[section] || resolvePublishedMicrositeAppearance(business, section);
    // Keep the published microsite appearance as the source of truth, but
    // add a modest readability lift for the small card surface.
    // Keep the card readable without obscuring the published microsite
    // background; the default current value resolves to roughly 48%.
    const readableOpacity = Math.min(0.5, Math.max(0.4, selected.overlay_opacity - 0.24));
    const alpha = Math.round(readableOpacity * 255).toString(16).padStart(2, '0');
    const overlay = `linear-gradient(${selected.overlay_color}${alpha}, ${selected.overlay_color}${alpha})`;
    return { backgroundColor: selected.background_color || fallbackColor, backgroundImage: overlay, borderColor: selected.border_color, color: text };
  };
  const frontStyle = cardStyle('business'); const backStyle = cardStyle('contact', '#0F172A');
  const phone = String(business.phone || '').trim(); const whatsapp = String(business.whatsapp_number || '').trim(); const showWhatsapp = Boolean(whatsapp) && phoneDigits(whatsapp) !== phoneDigits(phone); const website = String(business.website || '').trim(); const email = String(business.contact_email || '').trim(); const publicMicroSite = business.claimed_listing_published === true; const backTabIndex = flipped ? 0 : -1;
  const front = <div role="button" tabIndex={flipped ? -1 : 0} aria-label={`Show contact details for ${business.name}`} onClick={() => setFlipped(true)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setFlipped(true); } }} className="relative isolate flex h-full cursor-pointer flex-col items-center justify-center p-2 text-center focus:outline-none focus:ring-2 focus:ring-white/90" style={frontStyle}><CardImage source={(business.card_appearance?.business || resolvePublishedMicrositeAppearance(business, 'business')).background_image || ''} kind="background" enabled={visible} className="absolute inset-0 -z-20 h-full w-full object-cover" /><span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10" style={{backgroundImage: frontStyle.backgroundImage}} /><div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/80 bg-white/90 text-slate-900 shadow-sm">{logo ? <CardImage source={logo} enabled={visible} className="h-full w-full object-contain p-0.5" /> : <BriefcaseBusiness className="h-4 w-4" aria-hidden="true" />}</div><h3 className="mt-1 line-clamp-2 min-h-7 w-full text-[12px] font-black leading-[14px]" style={labelShadow}>{business.name}</h3>{category && <span className="mt-1 max-w-full truncate rounded-full px-2 py-0.5 text-[9px] font-bold leading-3 text-white" style={{ backgroundColor: accent, ...labelShadow }}>{category}</span>}{location && <p className="mt-1 flex max-w-full items-center gap-1 text-[9px] leading-3 text-white/85" style={labelShadow}><MapPin className="h-3 w-3 shrink-0" aria-hidden="true" /><span className="truncate">{location}</span></p>}</div>;
  const back = <div className="relative isolate flex h-full flex-col p-2 text-white" style={backStyle}><CardImage source={(business.card_appearance?.contact || resolvePublishedMicrositeAppearance(business, 'contact')).background_image || ''} kind="background" enabled={visible && flipped} className="absolute inset-0 -z-20 h-full w-full object-cover" /><span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10" style={{backgroundImage: backStyle.backgroundImage}} /><div className="min-h-0 flex-1 space-y-1 overflow-hidden text-[10px] leading-3"><p className="line-clamp-1 font-black" style={labelShadow}>{business.name}</p>{phone && <a tabIndex={backTabIndex} href={`tel:${phone}`} className="flex min-w-0 items-center gap-1 hover:text-white"><Phone className="h-3 w-3 shrink-0" /><span className="truncate">{phone}</span></a>}{showWhatsapp && <a tabIndex={backTabIndex} href={`https://wa.me/${phoneDigits(whatsapp)}`} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-1 hover:text-white"><MessageCircle className="h-3 w-3 shrink-0" /><span className="truncate">{whatsapp}</span></a>}{website && <UserSuppliedLink tabIndex={backTabIndex} href={website} className="flex min-w-0 items-center gap-1 hover:text-white"><Globe className="h-3 w-3 shrink-0" /><span className="truncate">{cleanWebsite(website)}</span></UserSuppliedLink>}{email && !showWhatsapp && <a tabIndex={backTabIndex} href={`mailto:${email}`} className="flex min-w-0 items-center gap-1 hover:text-white"><Mail className="h-3 w-3 shrink-0" /><span className="truncate">{email}</span></a>}</div>{publicMicroSite ? <Link prefetch={false} tabIndex={backTabIndex} href={getBusinessCanonicalPath(business, locale)} className="mt-1 inline-flex shrink-0 items-center justify-center rounded-md px-2 py-1 text-[10px] font-black text-white" style={{ backgroundColor: accent }}>{labels.visit}</Link> : <span className="mt-1 inline-flex shrink-0 items-center justify-center rounded-md bg-white/10 px-2 py-1 text-[9px] font-bold text-white/70">{labels.unavailable}</span>}<button type="button" tabIndex={backTabIndex} onClick={() => setFlipped(false)} className="mt-1 text-center text-[9px] text-white/75 underline">Back</button></div>;
  return <article ref={ref} className="claimed-business-card" onMouseEnter={() => canHover && setFlipped(true)} onMouseLeave={() => canHover && setFlipped(false)}><div className={`claimed-business-card__inner ${flipped ? 'is-flipped' : ''}`}><div className="claimed-business-card__side claimed-business-card__front" aria-hidden={flipped}>{front}</div><div className="claimed-business-card__side claimed-business-card__back" aria-hidden={!flipped}>{back}</div></div></article>;
}
