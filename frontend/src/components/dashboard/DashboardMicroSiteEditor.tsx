'use client';

import { useEffect, useMemo, useState } from 'react';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';
import BusinessMicroSiteExample from '@/components/BusinessMicroSiteExample';
import BusinessMicroSiteTextScreen from '@/components/BusinessMicroSiteTextScreen';
import BusinessMicroSiteGalleryScreen from '@/components/BusinessMicroSiteGalleryScreen';
import BusinessMicroSiteContactScreen from '@/components/BusinessMicroSiteContactScreen';
import MultiLocationPrototypePanel from '@/components/dashboard/MultiLocationPrototypePanel';
import type { MicroSiteMenuState } from '@/components/BusinessMicroSiteExample';
import type { DashboardBusiness } from './DashboardPageClient';

type Screen = 'business' | 'about' | 'what_we_do' | 'why_choose' | 'photos' | 'contact';
const screens: Screen[] = ['business', 'about', 'what_we_do', 'why_choose', 'photos', 'contact'];

type LocationOption = { id: number; name: string; country?: { id: number; code?: string } };
type Props = { lang?: string; form: DashboardBusiness; categoryOptions: Array<{ id: number; name: string }>; countryOptions?: Array<{ id: number; name: string; localized_name?: string }>; cityOptions: LocationOption[]; onChange: (field: string, value: unknown) => void; onUpload: (slot: number, file?: File) => void; onRemove: (slot: number, file?: File) => void; onLogoUpload?: (file?: File) => void; onLogoRemove?: () => void; backgroundImage?: string };

function identity(form: DashboardBusiness, categoryOptions: Props['categoryOptions']) {
  const category = categoryOptions.find((item) => item.id === Number(form.category_id)) || form.category || undefined;
  const additionalCategories = (form.additional_category_ids || []).map((id) => categoryOptions.find((item) => item.id === Number(id)) || form.additional_categories?.find((item) => item.id === Number(id))).filter(Boolean) as Array<{ id?: number; name: string }>;
  const cityName = form.city?.name || form.city_name || '';
  return { name: form.name, businessType: form.business_type, category, additionalCategories, location: [cityName, form.country?.name].filter(Boolean).join(', '), cityName, countryName: form.country?.name, countryCode: (form.country as { code?: string } | null)?.code, logoUrl: form.logo_url };
}

export default function DashboardMicroSiteEditor({ lang = 'en', form, categoryOptions, cityOptions, onChange, onUpload, onRemove, onLogoUpload, onLogoRemove, backgroundImage }: Props) {
  const [active, setActive] = useState<Screen>('business');
  const [countryOptions, setCountryOptions] = useState<Array<{ id: number; name: string; localized_name?: string }>>([]);
  const [availableCities, setAvailableCities] = useState<LocationOption[]>(cityOptions);
  const [logoBusy, setLogoBusy] = useState(false);
  const currentIndex = screens.indexOf(active);
  const menuStates: MicroSiteMenuState[] = screens.map((_, index) => index === currentIndex ? 'current' : 'completed');
  const siteIdentity = useMemo(() => identity(form, categoryOptions), [form, categoryOptions]);
  useEffect(() => { fetch(`${PUBLIC_API_BASE_URL}/api/listings/all-countries/?lang=${encodeURIComponent(lang)}`, { cache: 'no-store' }).then((response) => response.json()).then((data) => setCountryOptions(Array.isArray(data) ? data : data.value || data.results || [])).catch(() => undefined); }, [lang]);
  const navigate = (index: number) => { if (index >= 0 && index < screens.length) setActive(screens[index]); };
  const next = () => navigate(currentIndex + 1);
  const previous = () => navigate(currentIndex - 1);
  const screenBackgrounds = (form.microsite_backgrounds || {}) as Record<string, string>;
  const background = screenBackgrounds[active] || backgroundImage || form.background_image || undefined;
  const updateScreenBackground = (file?: File) => { if (!file) return; const url = URL.createObjectURL(file); onChange('microsite_backgrounds', { ...screenBackgrounds, [active]: url }); };

  const selectedCategoryIds = [form.category_id, ...(form.additional_category_ids || []).map((id) => Number(id))].filter((id): id is number => Number.isFinite(Number(id))).slice(0, 3);
  const setCategory = (index: number, value: string) => {
    const id = value ? Number(value) : undefined;
    const next = [...selectedCategoryIds];
    if (index === 0) {
      onChange('category_id', id);
      onChange('category', categoryOptions.find((item) => item.id === id) || null);
      return;
    }
    if (!id) next.splice(index, 1);
    else next[index] = id;
    const additional = next.slice(1).filter((item, itemIndex, items) => item && item !== next[0] && items.indexOf(item) === itemIndex);
    onChange('additional_category_ids', additional);
    onChange('additional_categories', additional.map((item) => categoryOptions.find((option) => option.id === item)).filter(Boolean));
  };
  const selectedCountryId = form.country?.id || (form as DashboardBusiness & { country_id?: number }).country_id || '';
  useEffect(() => {
    if (!selectedCountryId) { setAvailableCities([]); return; }
    fetch(`${PUBLIC_API_BASE_URL}/api/listings/all-cities/?country=${encodeURIComponent(String(selectedCountryId))}&lang=${encodeURIComponent(lang)}`, { cache: 'no-store' })
      .then((response) => response.json())
      .then((data) => setAvailableCities(Array.isArray(data) ? data : data.value || data.results || []))
      .catch(() => setAvailableCities(cityOptions.filter((city) => !city.country || city.country.id === Number(selectedCountryId))));
  }, [selectedCountryId, lang, cityOptions]);
  const validCities = availableCities.filter((city) => !city.country || city.country.id === Number(selectedCountryId));
  const setCountry = (value: string) => {
    const country = countryOptions.find((item) => item.id === Number(value));
    const currentCity = availableCities.find((city) => city.id === Number(form.city_id || form.city?.id)) || cityOptions.find((city) => city.id === Number(form.city_id || form.city?.id));
    const cityStillValid = currentCity?.country?.id === Number(value);
    onChange('country_id', value ? Number(value) : undefined);
    onChange('country', country || null);
    if (!cityStillValid) {
      onChange('city_id', undefined);
      onChange('city', null);
      onChange('city_name', '');
    }
  };
  const csrf = () => document.cookie.split(';').map((value) => value.trim().split('=')).find(([key]) => key === 'csrftoken')?.[1] || '';
  const handleLogoUpload = async (file?: File) => {
    if (!file || logoBusy) return;
    setLogoBusy(true);
    const body = new FormData(); body.append('logo', file);
    const response = await fetch(`/api/dashboard/businesses/${form.id}/logo/`, { method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': csrf() }, body });
    const data = await response.json().catch(() => ({}));
    if (response.ok) onChange('logo_url', data.logo_url || '');
    setLogoBusy(false);
  };
  const handleLogoRemove = async () => {
    if (logoBusy) return;
    setLogoBusy(true);
    const response = await fetch(`/api/dashboard/businesses/${form.id}/logo/`, { method: 'DELETE', credentials: 'include', headers: { 'X-CSRFToken': csrf() } });
    if (response.ok) onChange('logo_url', '');
    setLogoBusy(false);
  };
  const categoryEditor = <div className="flex flex-wrap justify-center gap-2" aria-label="Business categories">{[0, 1, 2].map((index) => <select key={index} value={selectedCategoryIds[index] || ''} onChange={(event) => setCategory(index, event.target.value)} aria-label={index === 0 ? 'Primary category' : `Additional category ${index}`} className="max-w-[11rem] rounded-lg border border-white/30 bg-white/95 px-2 py-2 text-sm font-bold text-slate-900 shadow-lg"><option value="">{index === 0 ? 'Primary category' : `Additional ${index}`}</option>{categoryOptions.filter((option) => !selectedCategoryIds.includes(option.id) || option.id === selectedCategoryIds[index]).map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select>)}</div>;
  const identityEditor = <div className="mt-4 grid w-full max-w-2xl gap-2 text-left sm:grid-cols-2"><label className="text-xs font-bold uppercase tracking-wider text-white/80">Country<select value={selectedCountryId} onChange={(event) => setCountry(event.target.value)} className="mt-1 w-full rounded-lg border border-white/30 bg-white/95 px-3 py-2 text-sm font-bold text-slate-900"><option value="">Select country</option>{countryOptions.map((country) => <option key={country.id} value={country.id}>{country.localized_name || country.name}</option>)}</select></label><label className="text-xs font-bold uppercase tracking-wider text-white/80">City<input list="dashboard-microsite-cities" value={form.city?.name || form.city_name || ''} onChange={(event) => { const typed = event.target.value; const match = validCities.find((city) => city.name.toLowerCase() === typed.trim().toLowerCase()); onChange('city_id', match?.id); onChange('city', match || null); onChange('city_name', match?.name || typed); }} placeholder="Search city" className="mt-1 w-full rounded-lg border border-white/30 bg-white/95 px-3 py-2 text-sm font-bold text-slate-900" /><datalist id="dashboard-microsite-cities">{validCities.map((city) => <option key={city.id} value={city.name} />)}</datalist></label></div>;
  const logoControls = <div className="mt-2 flex flex-wrap justify-center gap-2"><label className={`cursor-pointer rounded-full bg-slate-950/75 px-3 py-1.5 text-xs font-bold text-white ${logoBusy ? 'opacity-60' : ''}`}>Change logo<input type="file" accept="image/png,image/jpeg,image/webp" disabled={logoBusy} onChange={(event) => (onLogoUpload || handleLogoUpload)(event.target.files?.[0])} className="sr-only" /></label>{form.logo_url && <button type="button" disabled={logoBusy} onClick={() => (onLogoRemove || handleLogoRemove)()} className="rounded-full bg-slate-950/75 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60">Remove logo</button>}</div>;

  const backgroundControls = <label data-dashboard-editor={process.env.NODE_ENV !== 'production' ? 'six-screen-microsite' : undefined} className="absolute right-0 top-0 z-10 cursor-pointer rounded-full border border-white/25 bg-slate-950/70 px-4 py-2 text-xs font-bold text-white backdrop-blur-sm">Change background<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => updateScreenBackground(event.target.files?.[0])} className="sr-only" /></label>;
  const common = { lang, menuStates, onNavigate: navigate, identity: siteIdentity, backgroundImage: background, backgroundControls, accentColor: form.accent_color, overlayColor: form.overlay_color, overlayOpacity: form.overlay_opacity };
  const businessBackgroundControls = <>{backgroundControls}<MultiLocationPrototypePanel business={form} lang={lang} countryOptions={countryOptions} cityOptions={cityOptions} onLocationsChange={(field, value) => onChange(field, value)} /></>;

  const cardBackgrounds = [['#0F172A', 'Dark navy'], ['#1E293B', 'Slate'], ['#0F766E', 'Teal'], ['#1D4ED8', 'Blue']];
  return <><section className="mb-4 rounded-xl border border-slate-200 bg-white p-4"><p className="text-sm font-bold text-slate-700">Card appearance</p><div className="mt-2 flex flex-wrap gap-2">{cardBackgrounds.map(([color, label]) => <button key={color} type="button" title={label} aria-label={`Card background: ${label}`} onClick={() => onChange('card_background_color', color)} className="h-8 w-8 rounded-full border-2 border-white ring-1 ring-slate-300" style={{ backgroundColor: color, boxShadow: form.card_background_color === color ? `0 0 0 2px ${color}` : undefined }} />)}<button type="button" onClick={() => { onChange('card_text_color', '#FFFFFF'); onChange('card_secondary_text_color', '#DBEAFE'); }} className="rounded border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-800">Light text</button><button type="button" onClick={() => { onChange('card_text_color', '#0F172A'); onChange('card_secondary_text_color', '#334155'); }} className="rounded border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-800">Dark text</button></div></section><section className="dashboard-microsite-frame overflow-y-auto rounded-2xl">
    {active === 'business' && <BusinessMicroSiteExample {...common} backgroundControls={businessBackgroundControls} activeMenuItem={0} editable showBusinessType={false} replaceCategoryDisplay categoryEditor={categoryEditor} identityEditor={identityEditor} mediaControls={logoControls} website={form.website} onWebsiteChange={(value) => onChange('website', value)} onBusinessNameChange={(value) => onChange('name', value)} spokenLanguages={form.languages || []} onSpokenLanguagesChange={(value) => onChange('languages', value)} category={siteIdentity.category} additionalCategories={siteIdentity.additionalCategories} businessName={form.name} businessType={form.business_type} locationLabel={siteIdentity.location} cityName={siteIdentity.cityName} countryName={siteIdentity.countryName} countryCode={siteIdentity.countryCode} logoUrl={form.logo_url} forwardLabel="About Us →" onForward={next} />}
    {active === 'about' && <BusinessMicroSiteTextScreen {...common} title="about" activeMenuItem={1} value={form.description} prompt="About Us" placeholder="Tell customers about the business" onChange={(value) => onChange('description', value)} onNext={next} onPrevious={previous} />}
    {active === 'what_we_do' && <BusinessMicroSiteTextScreen {...common} title="what-we-do" activeMenuItem={2} value={form.description_2 || ''} prompt={form.section_2_title || 'What We Do'} placeholder="Describe what the business offers" onChange={(value) => onChange('description_2', value)} onNext={next} onPrevious={previous} />}
    {active === 'why_choose' && <BusinessMicroSiteTextScreen {...common} title="why-choose" activeMenuItem={3} value={form.description_3 || ''} prompt={form.section_3_title || 'Why Choose Us'} placeholder="Explain why customers choose this business" onChange={(value) => onChange('description_3', value)} onNext={next} onPrevious={previous} />}
    {active === 'photos' && <BusinessMicroSiteGalleryScreen {...common} photos={form.gallery_images || []} onNavigate={navigate} onUpload={onUpload} onRemove={onRemove} onContinue={next} onSkip={next} />}
    {active === 'contact' && <BusinessMicroSiteContactScreen {...common} contact={{ address: form.address_line1 || form.address, postcode: form.postal_code, phone: form.phone, whatsapp: form.whatsapp_number || '', public_email: form.contact_email || '' }} website={form.website} spokenLanguages={form.languages || []} onChange={(field, value) => onChange(field === 'public_email' ? 'contact_email' : field === 'postcode' ? 'postal_code' : field === 'whatsapp' ? 'whatsapp_number' : field, value)} onWebsiteChange={(value) => onChange('website', value)} onSpokenLanguagesChange={(value) => onChange('languages', value)} onReview={() => undefined} />}
  </section></>;
}
