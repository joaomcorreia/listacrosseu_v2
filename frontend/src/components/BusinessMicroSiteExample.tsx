'use client';

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { getBusinessMicroSiteScreen1Copy, getFreeBusinessAcquisitionCopy, getOnboardingFormCopy, getMicroSiteUiCopy } from '@/i18n/translations';
import SpokenLanguagePicker from '@/components/business/SpokenLanguagePicker';
import { resolvePresentationStyle } from '@/lib/presentationStyle';
import UserSuppliedLink from '@/components/UserSuppliedLink';
import { normalizeSpokenLanguages, spokenLanguageCountryName, spokenLanguageDetails, spokenLanguageName } from '@/lib/spokenLanguages';
import MicroSiteFlag from '@/components/business/MicroSiteFlag';
import Link from 'next/link';
import { localizedCategoryPath } from '@/lib/localized-routes';

type CategoryLike = { id?: number; name?: string; slug?: string; localized_name?: string; localized_slug?: string; is_public?: boolean; visibility_mode?: string; directory_link_eligible?: boolean };
export type MicroSiteMenuState = 'future' | 'current' | 'completed' | 'skipped';

type Props = {
  category?: CategoryLike;
  additionalCategories?: CategoryLike[];
  businessName?: string;
  businessType?: string;
  locationLabel?: string;
  cityName?: string;
  countryName?: string;
  countryCode?: string;
  backgroundImage?: string;
  logoUrl?: string;
  accentColor?: string;
  overlayColor?: string;
  overlayOpacity?: number;
  lang: string;
  editable?: boolean;
  categoryEditor?: ReactNode;
  identityEditor?: ReactNode;
  replaceCategoryDisplay?: boolean;
  mediaControls?: ReactNode;
  backgroundControls?: ReactNode;
  footerControls?: ReactNode;
  forwardLabel?: string;
  onForward?: () => void;
  backLabel?: string;
  onBack?: () => void;
  activeMenuItem?: number;
  menuStates?: MicroSiteMenuState[];
  onNavigate?: (index: number) => void;
  onBusinessNameChange?: (value: string) => void;
  onBusinessTypeChange?: (value: string) => void;
  spokenLanguages?: string[];
  onSpokenLanguagesChange?: (value: string[]) => void;
  website?: string;
  onWebsiteChange?: (value: string) => void;
  showBusinessType?: boolean;
  visibleMenuItems?: number[];
  showForwardAction?: boolean;
  showServicesPreview?: boolean;
};

const cafeCopy = {
  eyebrow: 'Café Ribeira',
  title: 'Sabores portugueses, num espaço acolhedor',
  description: 'Café português em Antuérpia com pastelaria, pequenos-almoços e refeições ligeiras para desfrutar no local ou levar.',
  services: ['Pastéis de nata', 'Café e pequenos-almoços', 'Bifanas e refeições ligeiras'],
};
const reviewCopy = {
  en: { submit: 'Create my free Business MicroSite', loading: 'Creating your MicroSite…', success: 'Your free Business MicroSite has been created.', error: 'We could not submit your MicroSite. Please try again.' },
  pt: { submit: 'Criar o meu Business MicroSite gratuito', loading: 'A criar o seu MicroSite…', success: 'O seu Business MicroSite gratuito foi criado.', error: 'Não foi possível enviar o seu MicroSite. Tente novamente.' },
  nl: { submit: 'Mijn gratis Business MicroSite maken', loading: 'Uw MicroSite wordt gemaakt…', success: 'Uw gratis Business MicroSite is aangemaakt.', error: 'Uw MicroSite kon niet worden verzonden. Probeer het opnieuw.' },
  fr: { submit: 'Créer mon Business MicroSite gratuit', loading: 'Création de votre MicroSite…', success: 'Votre Business MicroSite gratuit a été créé.', error: 'Votre MicroSite n’a pas pu être envoyé. Réessayez.' },
  de: { submit: 'Meine kostenlose Business-MicroSite erstellen', loading: 'Ihre MicroSite wird erstellt…', success: 'Ihre kostenlose Business-MicroSite wurde erstellt.', error: 'Ihre MicroSite konnte nicht gesendet werden. Versuchen Sie es erneut.' },
  es: { submit: 'Crear mi Business MicroSite gratis', loading: 'Creando su MicroSite…', success: 'Su Business MicroSite gratuito ha sido creado.', error: 'No se ha podido enviar su MicroSite. Inténtelo de nuevo.' },
} as const;

function isCafeCategory(category?: CategoryLike) {
  const value = `${category?.name || ''} ${category?.slug || ''} ${category?.localized_name || ''}`
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return value.includes('cafe') || value.includes('coffee') || value.includes('restaurant');
}

function hexToRgba(hex: string, opacity: number) {
  const channels = hex.replace('#', '').match(/.{2}/g)?.map((channel) => Number.parseInt(channel, 16)) || [15, 23, 42];
  return `rgba(${channels[0]}, ${channels[1]}, ${channels[2]}, ${opacity})`;
}

export default function BusinessMicroSiteExample({ category, additionalCategories = [], businessName, businessType, locationLabel, cityName, countryName, countryCode, backgroundImage, logoUrl, accentColor, overlayColor, overlayOpacity, lang, editable = false, categoryEditor, identityEditor, replaceCategoryDisplay = false, mediaControls, backgroundControls, footerControls, forwardLabel, onForward, backLabel, onBack, activeMenuItem = 0, menuStates, onNavigate, onBusinessNameChange, onBusinessTypeChange, spokenLanguages = [], onSpokenLanguagesChange, website = '', onWebsiteChange, showBusinessType = true, visibleMenuItems, showForwardAction = true, showServicesPreview = true }: Props) {
  const [reviewStatus, setReviewStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [isReviewMode, setIsReviewMode] = useState(false);
  const copy = getFreeBusinessAcquisitionCopy(lang);
  const formCopy = getOnboardingFormCopy(lang);
  const screenCopy = getBusinessMicroSiteScreen1Copy(lang);
  const uiCopy = getMicroSiteUiCopy(lang);
  const cafe = isCafeCategory(category);
  const cafeExample = cafe || (!category && !businessName?.trim());
  const displayName = businessName?.trim() || (cafeExample ? cafeCopy.eyebrow : copy.microBrand);
  const chips = cafeExample && !category ? [{ name: 'Restaurant' }, { name: 'Café' }] : [category, ...additionalCategories].filter(Boolean) as CategoryLike[];
  const services = cafeExample ? cafeCopy.services : copy.microFallbackServices;
  const effectiveBackground = backgroundImage || '/images/eu-map-default-background.png';
  const effectiveLocation = locationLabel || (cafeExample ? 'Antwerp, Belgium' : 'Across Europe');
  const presentation = resolvePresentationStyle({ accent_color: accentColor, overlay_color: overlayColor, overlay_opacity: overlayOpacity, background_image: effectiveBackground, image_url: '' });
  const homeScreen = activeMenuItem === 0;
  const locationParts = effectiveLocation.split(',').map((part) => part.trim()).filter(Boolean);
  const displayCity = cityName || locationParts[0] || effectiveLocation;
  const rawCountry = countryName || locationParts[1] || '';
  const displayCountry = rawCountry.replace(new RegExp(`^${countryCode || ''}\\s+`, 'i'), '').trim();
  const displayLanguages = normalizeSpokenLanguages(spokenLanguages);
  const themeStyle = {
    '--microsite-accent': presentation.accent,
    '--microsite-overlay': hexToRgba(presentation.overlay, presentation.overlayOpacity),
    '--microsite-accent-soft': hexToRgba(presentation.accent, 0.78),
  } as CSSProperties;
  const states = menuStates || screenCopy.menu.map((_, index) => index < activeMenuItem ? 'completed' : index === activeMenuItem ? 'current' : 'future') as MicroSiteMenuState[];
  const backHandler = onBack || (activeMenuItem > 0 && onNavigate ? () => onNavigate(activeMenuItem - 1) : undefined);
  const menuItemIndexes = visibleMenuItems || screenCopy.menu.map((_, index) => index);
  useEffect(() => { const handleSubmit = () => { setReviewStatus('submitting'); window.dispatchEvent(new Event('listacrosseu-review-submit')); }; const handleStatus = (event: Event) => setReviewStatus((event as CustomEvent<'success' | 'error'>).detail); window.addEventListener('listacrosseu-review-submit-click', handleSubmit); window.addEventListener('listacrosseu-review-submit-status', handleStatus); try { const saved = JSON.parse(localStorage.getItem('listacrosseu_business_microsite_onboarding_v1') || '{}'); setIsReviewMode(sessionStorage.getItem('listacrosseu-review-mode') === '1' || Boolean(saved.reviewMode)); if (!saved.reviewMode) setReviewStatus('idle'); } catch { setIsReviewMode(sessionStorage.getItem('listacrosseu-review-mode') === '1'); setReviewStatus('idle'); } return () => { window.removeEventListener('listacrosseu-review-submit-click', handleSubmit); window.removeEventListener('listacrosseu-review-submit-status', handleStatus); }; }, []);
  const reviewLabels = reviewCopy[lang as keyof typeof reviewCopy] || reviewCopy.en;
  const showReviewAction = reviewStatus !== 'idle' || isReviewMode;

  return (
    <>
    <section className={`relative overflow-visible bg-slate-950 text-white shadow-2xl ${homeScreen ? 'rounded-[1.35rem] border-[3px]' : 'rounded-[2rem] border-2'}`} style={{ ...themeStyle, borderColor: 'var(--microsite-accent)' }} aria-label={copy.previewTitle}>
      <div className="pointer-events-none absolute inset-0 rounded-[inherit] bg-cover bg-center" style={{ backgroundImage: `linear-gradient(180deg, var(--microsite-overlay), var(--microsite-overlay)), url("${effectiveBackground}")` }} />
      <div className={`relative mx-auto px-5 sm:px-10 ${homeScreen ? 'min-h-[635px] max-w-[1200px] py-5 sm:py-7 lg:px-14' : 'min-h-[620px] max-w-7xl py-6 sm:py-8 lg:px-16'}`}>
        {backgroundControls}
        <nav className="flex flex-wrap justify-center gap-x-5 gap-y-2 border-b border-white/20 pb-5 text-sm font-bold sm:gap-x-8 sm:text-base" aria-label={uiCopy.navigation}>
          {screenCopy.menu.map((item, index) => { if (!menuItemIndexes.includes(index)) return null; const state = states[index] || 'future'; if ((state === 'completed' || state === 'skipped') && onNavigate) return <button type="button" key={item} onClick={() => onNavigate(index)} className="text-white/85 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-300">{item}</button>; if (state === 'future') return <button type="button" key={item} disabled className="cursor-default text-white/45">{item}</button>; return <span key={item} className="font-black" style={{ color: 'var(--microsite-accent)' }} aria-current="step">{item}</span>; })}
        </nav>
        <div className={`flex flex-col items-center text-center ${homeScreen ? 'min-h-[550px] justify-start pt-9 sm:pt-10' : 'min-h-[540px] justify-center'}`}>
          <div className="relative mb-5">
            {logoUrl ? <img src={logoUrl} alt={`${displayName} logo`} className={`h-[134px] w-[134px] rounded-full border-2 border-slate-800 bg-white object-cover shadow-2xl ${homeScreen ? 'mt-[4.5rem]' : ''}`} /> : <div className={`flex h-[134px] w-[134px] items-center justify-center rounded-full border-2 border-slate-800 bg-white text-5xl font-black shadow-2xl ${homeScreen ? 'mt-[4.5rem]' : ''}`} style={{ color: 'var(--microsite-accent)' }} aria-label={`${displayName} logo placeholder`}>{displayName.charAt(0).toUpperCase()}</div>}
            {mediaControls}
          </div>
          {editable ? <label className="w-full max-w-2xl"><span className="sr-only">{screenCopy.businessName}</span><input required value={businessName || ''} onChange={(event) => onBusinessNameChange?.(event.target.value)} placeholder={screenCopy.businessName} className="w-full border-b border-white/35 bg-transparent px-2 text-center text-2xl font-black tracking-tight text-white outline-none placeholder:text-white/55 focus:border-blue-300 sm:text-4xl" /></label> : <h2 className="text-4xl font-black tracking-tight sm:text-5xl">{displayName}</h2>}
          <div className={`flex max-w-4xl flex-wrap justify-center gap-2 ${homeScreen ? 'mt-8 sm:gap-4' : 'mt-7'}`}>
            {!replaceCategoryDisplay && chips.slice(0, 6).map((chip, index) => {
              const eligible = !editable && chip.id && chip.slug && chip.is_public === true && chip.visibility_mode === 'normal' && chip.directory_link_eligible === true && chip.slug !== 'uncategorized';
              const className = 'rounded-xl px-5 py-2 text-lg font-black shadow-lg sm:text-2xl';
              const style = { backgroundColor: index === 0 ? 'var(--microsite-accent)' : 'color-mix(in srgb, var(--microsite-accent) 78%, white)' };
              const label = chip.localized_name || chip.name;
              return eligible
                ? <Link key={`${chip.id || chip.name}-${index}`} href={localizedCategoryPath(lang, chip.localized_slug || chip.slug!)} className={className} style={style}>{label}</Link>
                : <span key={`${chip.id || chip.name}-${index}`} className={className} style={style}>{label}</span>;
            })}
            {editable && categoryEditor}
          </div>
          {showBusinessType && (editable ? <label className="mt-7 w-full max-w-xl"><span className="sr-only">{screenCopy.businessType}</span><input required value={businessType || ''} onChange={(event) => onBusinessTypeChange?.(event.target.value)} placeholder={screenCopy.businessType} className="w-full border-b-2 border-white/30 bg-transparent px-2 text-center text-2xl font-bold tracking-wide text-white outline-none placeholder:text-white/55 focus:border-blue-300 sm:text-4xl" /></label> : <p className="mt-7 text-2xl font-bold tracking-wide sm:text-4xl">{businessType || (cafeExample ? 'Portuguese café and light meals' : uiCopy.localBusinessServices)}</p>)}
          {homeScreen ? <div className="mt-8 grid w-full max-w-3xl gap-3 sm:grid-cols-2"><div className="rounded-xl px-4 py-2.5 text-lg font-bold tracking-wide sm:text-2xl" style={{ backgroundColor: 'var(--microsite-accent-soft)' }}>{displayCity}</div><div className="flex items-center justify-center gap-3 rounded-xl px-4 py-2.5 text-lg font-bold tracking-wide sm:text-2xl" style={{ backgroundColor: 'var(--microsite-accent-soft)' }}>{countryCode && <MicroSiteFlag countryCode={countryCode} className="h-5 w-8 sm:h-6 sm:w-10" />}<span>{displayCountry || effectiveLocation}</span></div></div> : <p className="mt-8 text-xl font-bold tracking-wide sm:text-3xl">{effectiveLocation}</p>}
          {editable && identityEditor}
          {editable && onSpokenLanguagesChange ? <div className="mt-5 w-full max-w-xl text-left"><p className="mb-2 text-sm font-bold text-white">{formCopy.spokenLanguages}</p><SpokenLanguagePicker value={spokenLanguages} onChange={onSpokenLanguagesChange} /></div> : displayLanguages.length > 0 && <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-sm font-bold text-white/90" aria-label={uiCopy.languagesSpoken}><span className="mr-1 font-bold">{uiCopy.languagesSpoken}:</span>{displayLanguages.map((language) => { const details = spokenLanguageDetails(language); const country = spokenLanguageCountryName(language); const label = country ? `${spokenLanguageName(language)} - ${country}` : spokenLanguageName(language); return <span key={language} title={label} aria-label={label} className="inline-flex items-center rounded-full border border-white/30 bg-slate-950/45 px-2 py-1">{details?.flagCountryCode ? <MicroSiteFlag countryCode={details.flagCountryCode} className="h-4 w-6" /> : null}</span>; })}</div>}
          {footerControls}
          <div className={`mt-12 flex w-full items-center ${backHandler ? 'justify-between gap-4' : 'justify-end'}`}>
            {backHandler && <button type="button" onClick={backHandler} className="rounded-xl bg-slate-950/65 px-5 py-3 text-lg font-black text-white shadow-lg transition hover:bg-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-300 sm:text-2xl">{backLabel || `← ${screenCopy.menu[activeMenuItem - 1]}`}</button>}
            {showForwardAction && (onForward || (editable && activeMenuItem === 0)) ? <button type="button" onClick={onForward || (() => window.dispatchEvent(new Event('listacrosseu-business-forward')))} className="rounded-xl px-5 py-3 text-lg font-black text-white shadow-lg transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-300 sm:text-2xl" style={{ backgroundColor: 'var(--microsite-accent)' }}>{forwardLabel || `${screenCopy.menu[1]} →`}</button> : showForwardAction ? <div className="text-lg font-black text-white/90 sm:text-2xl">{forwardLabel || `${screenCopy.menu[1]} →`}</div> : null}
          </div>
          {editable && onWebsiteChange ? <label className="mt-[1.7rem] w-full max-w-xl"><span className="sr-only">{formCopy.website}</span><input type="url" value={website} onChange={(event) => onWebsiteChange(event.target.value)} placeholder={formCopy.website} className="w-full rounded-lg border border-white/25 bg-slate-950/45 px-3 py-2 text-center text-sm text-white placeholder:text-white/60 outline-none focus:border-blue-300" /></label> : website && <UserSuppliedLink href={website} className="mt-[1.7rem] text-base font-bold text-white underline underline-offset-4">{website}</UserSuppliedLink>}
        </div>
      </div>
      {!editable && showServicesPreview && <div className="bg-white px-6 py-5 text-slate-900"><div className="grid gap-4 sm:grid-cols-3">{services.map((service, index) => <div key={service} className="border-l-2 border-blue-600 pl-4"><p className="text-xs font-bold uppercase tracking-widest text-slate-400">0{index + 1}</p><p className="mt-1 font-bold">{service}</p></div>)}</div></div>}
      <p className="bg-slate-50 px-6 py-3 text-center text-xs font-medium text-slate-500">{copy.microNote}</p>
    </section>
      {showReviewAction && <div className="mx-auto mt-5 max-w-5xl text-center"><button type="button" disabled={reviewStatus === 'submitting' || reviewStatus === 'success'} onClick={() => window.dispatchEvent(new Event('listacrosseu-review-submit-click'))} className="rounded-xl bg-blue-700 px-6 py-3 text-base font-black text-white shadow-lg disabled:cursor-not-allowed disabled:opacity-60">{reviewStatus === 'submitting' ? reviewLabels.loading : reviewStatus === 'success' ? reviewLabels.success : reviewLabels.submit}</button>{reviewStatus === 'error' && <p className="mt-2 text-sm font-semibold text-red-700">{reviewLabels.error}</p>}</div>}
    </>
  );
}
