'use client';

import { FormEvent, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Loader2 } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';
import BusinessMicroSiteExample, { type MicroSiteMenuState } from '@/components/BusinessMicroSiteExample';
import BusinessMicroSiteTextScreen, { type TextScreenKey } from '@/components/BusinessMicroSiteTextScreen';
import BusinessMicroSiteGalleryScreen from '@/components/BusinessMicroSiteGalleryScreen';
import BusinessMicroSiteContactScreen from '@/components/BusinessMicroSiteContactScreen';
import CategoryAutocomplete, { useCategoryAssignmentLimit, type CategoryOption } from '@/components/business/CategoryAutocomplete';
import PrimaryLanguageSelect from '@/components/business/PrimaryLanguageSelect';
import { getBusinessMicroSiteScreen1Copy, getOnboardingFormCopy, getTranslations } from '@/i18n/translations';

type Option = CategoryOption & { code?: string; country?: { id: number; name: string; code?: string } };
type FormData = { name: string; category_id: string; primary_language: string; additional_category_ids: string[]; category_suggestion: string; business_type: string; city_id: string; country_id: string; description: string; products: string[]; offer_notes: string; why_text: string; why_suggestions: string[]; why_custom_reasons: string[]; region: string; phone: string; whatsapp_number: string; account_email: string; contact_email: string; languages: string[]; website: string; logo_url: string; background_image: string; logo_file?: File | string; background_file?: File | string; address: string; postal_code: string; accent_color: string; overlay_color: string; overlay_opacity: number; visibility: Record<string, boolean> };
type ScreenDraft = { text: string; completed: boolean; skipped: boolean; background_override: string };
type OnboardingScreens = Record<TextScreenKey, ScreenDraft>;
type GalleryDraft = { photos: string[]; completed: boolean; skipped: boolean; background_override: string };
type ContactDraft = { address: string; postcode: string; phone: string; whatsapp: string; public_email: string; completed: boolean; skipped: boolean; background_override: string };
type DraftSnapshot = { form: FormData; screens: OnboardingScreens; gallery: GalleryDraft; contact: ContactDraft; reviewMode: boolean; activeScreen: 'business' | TextScreenKey | 'photos' | 'contact' };
const emptyForm: FormData = { name: '', category_id: '', primary_language: '', additional_category_ids: [], category_suggestion: '', business_type: '', city_id: '', country_id: '', description: '', products: [''], offer_notes: '', why_text: '', why_suggestions: [], why_custom_reasons: [''], region: '', phone: '', whatsapp_number: '', account_email: '', contact_email: '', languages: [], website: '', logo_url: '', background_image: '', address: '', postal_code: '', accent_color: '#2563EB', overlay_color: '#0F172A', overlay_opacity: 0.72, visibility: { address: true, phone: true, whatsapp: true, email: true, website: true, languages: true, description: true, business_type: true } };
const DESCRIPTION_MAX_LENGTH = 2000;
const DRAFT_KEY = 'listacrosseu_business_microsite_onboarding_v1';
const LEGACY_DRAFT_KEY = 'listacrosseu-new-business-draft';
const emptyScreens: OnboardingScreens = { about: { text: '', completed: false, skipped: false, background_override: '' }, what_we_do: { text: '', completed: false, skipped: false, background_override: '' }, why_choose: { text: '', completed: false, skipped: false, background_override: '' } };
const emptyGallery: GalleryDraft = { photos: ['', '', '', ''], completed: false, skipped: false, background_override: '' };
const emptyContact: ContactDraft = { address: '', postcode: '', phone: '', whatsapp: '', public_email: '', completed: false, skipped: false, background_override: '' };
const textScreenCopy: Record<string, Record<TextScreenKey, { title: string; prompt: string; placeholder: string }>> = {
  en: { about: { title: 'About Us', prompt: 'Tell your customers about your business', placeholder: 'You can mention when the business started, where you are based, who founded it, or anything else you would like customers to know.' }, what_we_do: { title: 'What We Do', prompt: 'Tell your customers what products or services you offer', placeholder: 'For example: breakfast and daily menus, plumbing repairs, bookkeeping, custom furniture, home removals...' }, why_choose: { title: 'Why Choose Us', prompt: 'Tell customers what makes your business a good choice', placeholder: 'For example: experience, quick service, fresh products, custom options, multilingual service, convenient location...' } },
  pt: { about: { title: 'Sobre nós', prompt: 'Fale aos seus clientes sobre a sua empresa', placeholder: 'Pode indicar quando a empresa começou, onde está sediada, quem a fundou ou outra informação que queira partilhar.' }, what_we_do: { title: 'O que fazemos', prompt: 'Fale aos seus clientes sobre os produtos ou serviços que oferece', placeholder: 'Por exemplo: pequenos-almoços e menus diários, reparações de canalização, contabilidade, mobiliário por medida...' }, why_choose: { title: 'Porquê escolher-nos', prompt: 'Diga aos clientes o que torna a sua empresa uma boa escolha', placeholder: 'Por exemplo: experiência, serviço rápido, produtos frescos, opções personalizadas, serviço multilingue...' } },
  nl: { about: { title: 'Over ons', prompt: 'Vertel uw klanten over uw bedrijf', placeholder: 'Vertel wanneer het bedrijf begon, waar u gevestigd bent, wie het heeft opgericht of wat klanten nog moeten weten.' }, what_we_do: { title: 'Wat we doen', prompt: 'Vertel uw klanten welke producten of diensten u aanbiedt', placeholder: 'Bijvoorbeeld: ontbijt en dagmenu’s, loodgieterswerk, boekhouding, maatmeubels, verhuisdiensten...' }, why_choose: { title: 'Waarom voor ons kiezen', prompt: 'Vertel klanten waarom uw bedrijf een goede keuze is', placeholder: 'Bijvoorbeeld: ervaring, snelle service, verse producten, maatwerk, meertalige service...' } },
  fr: { about: { title: 'À propos', prompt: 'Parlez de votre entreprise à vos clients', placeholder: 'Indiquez quand l’entreprise a commencé, où elle se trouve, qui l’a fondée ou toute autre information utile.' }, what_we_do: { title: 'Nos services', prompt: 'Présentez les produits ou services que vous proposez', placeholder: 'Par exemple : petits-déjeuners et menus du jour, plomberie, comptabilité, mobilier sur mesure...' }, why_choose: { title: 'Pourquoi nous choisir', prompt: 'Expliquez pourquoi votre entreprise est un bon choix', placeholder: 'Par exemple : expérience, service rapide, produits frais, solutions sur mesure, service multilingue...' } },
  de: { about: { title: 'Über uns', prompt: 'Erzählen Sie Ihren Kunden von Ihrem Unternehmen', placeholder: 'Sie können den Beginn des Unternehmens, Ihren Standort, die Gründung oder andere wichtige Informationen nennen.' }, what_we_do: { title: 'Was wir tun', prompt: 'Erzählen Sie Ihren Kunden, welche Produkte oder Leistungen Sie anbieten', placeholder: 'Zum Beispiel: Frühstück und Tagesmenüs, Klempnerarbeiten, Buchhaltung, Möbel nach Maß...' }, why_choose: { title: 'Warum Sie uns wählen sollten', prompt: 'Erklären Sie, warum Ihr Unternehmen eine gute Wahl ist', placeholder: 'Zum Beispiel: Erfahrung, schneller Service, frische Produkte, individuelle Lösungen, mehrsprachiger Service...' } },
  es: { about: { title: 'Sobre nosotros', prompt: 'Cuente a sus clientes quién es su empresa', placeholder: 'Puede indicar cuándo empezó la empresa, dónde se encuentra, quién la fundó u otra información importante.' }, what_we_do: { title: 'Qué hacemos', prompt: 'Cuente a sus clientes qué productos o servicios ofrece', placeholder: 'Por ejemplo: desayunos y menús diarios, reparaciones de fontanería, contabilidad, muebles a medida...' }, why_choose: { title: 'Por qué elegirnos', prompt: 'Explique por qué su empresa es una buena elección', placeholder: 'Por ejemplo: experiencia, servicio rápido, productos frescos, opciones a medida, atención multilingüe...' } },
};
const duplicateWarnings: Record<string, string> = { en: 'Your business may already be listed.', pt: 'A sua empresa pode já estar listada.', nl: 'Uw bedrijf staat mogelijk al vermeld.', fr: 'Votre entreprise est peut-être déjà répertoriée.', de: 'Ihr Unternehmen ist möglicherweise bereits eingetragen.', es: 'Es posible que su empresa ya esté incluida.' };

function csrfToken() { return document.cookie.split(';').map((value) => value.trim().split('=')).find(([key]) => key === 'csrftoken')?.[1] || ''; }
function objectUrl(ref: MutableRefObject<string>, file: File) { if (ref.current) URL.revokeObjectURL(ref.current); const url = URL.createObjectURL(file); ref.current = url; return url; }

export default function ListYourBusinessPageClient({ lang }: { lang: string }) {
  const categoryAssignmentLimit = useCategoryAssignmentLimit();
  const t = getTranslations(lang);
  const copy = getOnboardingFormCopy(lang);
  const screenCopy = getBusinessMicroSiteScreen1Copy(lang);
  const validationMessage = screenCopy.validation.replace(/,?\s*(business type|o tipo de atividade|bedrijfstype|l[’']activité|Unternehmenstyp|el tipo de negocio)/i, '');
  const missingFieldMessages: Record<string, Record<string, string>> = {
    en: { name: 'Please enter your business name.', category: 'Please select a category.', country: 'Please select a country.', city: 'Please select a city.', email: 'Please provide an account email.' },
    pt: { name: 'Introduza o nome da empresa.', category: 'Selecione uma categoria.', country: 'Selecione um país.', city: 'Selecione uma cidade.', email: 'Indique um email da conta.' },
    nl: { name: 'Vul de naam van uw bedrijf in.', category: 'Kies een categorie.', country: 'Kies een land.', city: 'Kies een stad.', email: 'Vul een e-mailadres van de account in.' },
    fr: { name: 'Saisissez le nom de votre entreprise.', category: 'Sélectionnez une catégorie.', country: 'Sélectionnez un pays.', city: 'Sélectionnez une ville.', email: 'Indiquez une adresse e-mail de compte.' },
    de: { name: 'Geben Sie den Namen Ihres Unternehmens ein.', category: 'Wählen Sie eine Kategorie.', country: 'Wählen Sie ein Land.', city: 'Wählen Sie eine Stadt.', email: 'Geben Sie eine Konto-E-Mail-Adresse an.' },
    es: { name: 'Introduzca el nombre de su empresa.', category: 'Seleccione una categoría.', country: 'Seleccione un país.', city: 'Seleccione una ciudad.', email: 'Indique un correo de cuenta.' },
  };
  const searchParams = useSearchParams();
  const nextAction = searchParams.get('next') === 'generated-website' ? 'generated-website' : '';
  const [form, setForm] = useState<FormData>(emptyForm);
  const [categories, setCategories] = useState<Option[]>([]);
  const [cities, setCities] = useState<Option[]>([]);
  const [countries, setCountries] = useState<Option[]>([]);
  const [authenticatedEmail, setAuthenticatedEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [duplicates, setDuplicates] = useState<Array<{ id: number; name: string; slug: string; canonical_path: string }>>([]);
  const [suggestingCategory, setSuggestingCategory] = useState(false);
  const [activeScreen, setActiveScreen] = useState<'business' | TextScreenKey | 'photos' | 'contact'>('business');
  const [screens, setScreens] = useState<OnboardingScreens>(emptyScreens);
  const [gallery, setGallery] = useState<GalleryDraft>(emptyGallery);
  const [contact, setContact] = useState<ContactDraft>(emptyContact);
  const [logoPreview, setLogoPreview] = useState('');
  const [backgroundPreview, setBackgroundPreview] = useState('');
  const [reviewMode, setReviewMode] = useState(false);
  const [finalSubmitting, setFinalSubmitting] = useState(false);
  const [draftHydrated, setDraftHydrated] = useState(false);
  const logoObjectUrl = useRef('');
  const backgroundObjectUrl = useRef('');
  const screenBackgroundUrls = useRef<Record<string, string>>({});
  const galleryPhotoUrls = useRef<string[]>([]);
  const galleryFiles = useRef<Array<File | undefined>>([]);
  const galleryBackgroundUrl = useRef('');
  const hydrationStarted = useRef(false);
  const draftRef = useRef<DraftSnapshot>({ form, screens, gallery, contact, reviewMode, activeScreen });
  draftRef.current = { form, screens, gallery, contact, reviewMode, activeScreen };

  useEffect(() => () => { if (logoObjectUrl.current) URL.revokeObjectURL(logoObjectUrl.current); if (backgroundObjectUrl.current) URL.revokeObjectURL(backgroundObjectUrl.current); Object.values(screenBackgroundUrls.current).forEach((url) => URL.revokeObjectURL(url)); galleryPhotoUrls.current.forEach((url) => URL.revokeObjectURL(url)); if (galleryBackgroundUrl.current) URL.revokeObjectURL(galleryBackgroundUrl.current); }, []);

  useEffect(() => {
    if (hydrationStarted.current) return;
    hydrationStarted.current = true;
    const saved = localStorage.getItem(DRAFT_KEY) || (searchParams.get('resume') === '1' ? sessionStorage.getItem(LEGACY_DRAFT_KEY) : null);
    if (saved) try { const parsed = JSON.parse(saved); setForm({ ...emptyForm, ...parsed.form, ...parsed, languages: parsed.languages || parsed.contact?.spoken_languages || [], website: parsed.website || parsed.contact?.website || '', account_email: '', contact_email: parsed.contact_email || '' }); setScreens({ ...emptyScreens, ...(parsed.screens || {}) }); setGallery({ ...emptyGallery, ...(parsed.gallery || {}), photos: Array.isArray(parsed.gallery?.photos) ? [...parsed.gallery.photos, '', '', '', ''].slice(0, 4) : emptyGallery.photos }); setContact({ ...emptyContact, ...(parsed.contact || {}) }); setReviewMode(Boolean(parsed.reviewMode)); setActiveScreen(parsed.activeScreen || 'business'); } catch { localStorage.removeItem(DRAFT_KEY); }
    setDraftHydrated(true);
    Promise.all(['all-categories', 'all-cities', 'all-countries'].map((path) => fetch(`${PUBLIC_API_BASE_URL}/api/listings/${path}/?lang=${encodeURIComponent(lang)}`, path === 'all-categories' ? { cache: 'no-store' } : undefined).then((response) => response.json())))
      .then(([categoryData, cityData, countryData]) => { setCategories(Array.isArray(categoryData) ? categoryData : categoryData.value || categoryData.results || []); setCities(Array.isArray(cityData) ? cityData : cityData.value || cityData.results || []); setCountries(Array.isArray(countryData) ? countryData : countryData.value || countryData.results || []); })
      .catch(() => setError(t.messages.error)).finally(() => setLoading(false));
    fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/auth/`, { credentials: 'include', cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((data: { authenticated?: boolean; user?: { email?: string } } | null) => {
        const email = data?.authenticated && data.user?.email ? data.user.email.trim() : '';
        if (!email) return;
        setAuthenticatedEmail(email);
        const next = { ...draftRef.current.form, account_email: email };
        draftRef.current.form = next;
        setForm(next);
      })
      .catch(() => { /* anonymous onboarding keeps its explicit account-email field */ });
  }, [lang, searchParams, t.messages.error]);

  useEffect(() => {
    if (!draftHydrated) return;
    const persistableScreens = Object.fromEntries(Object.entries(screens).map(([key, value]) => [key, { ...value, background_override: value.background_override.startsWith('blob:') ? '' : value.background_override }]));
    const persistableGallery = { ...gallery, photos: gallery.photos.map((photo) => photo.startsWith('blob:') ? '' : photo), background_override: gallery.background_override.startsWith('blob:') ? '' : gallery.background_override };
    const persistableContact = { address: contact.address, postcode: contact.postcode, phone: contact.phone, whatsapp: contact.whatsapp, public_email: contact.public_email, completed: contact.completed, skipped: contact.skipped, background_override: contact.background_override.startsWith('blob:') ? '' : contact.background_override };
    const persistable = { ...form, account_email: '', logo_file: undefined, background_file: undefined, logo_url: form.logo_url.startsWith('blob:') ? '' : form.logo_url, background_image: form.background_image.startsWith('blob:') ? '' : form.background_image, screens: persistableScreens, gallery: persistableGallery, contact: persistableContact, reviewMode, activeScreen };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(persistable));
    if (reviewMode) sessionStorage.setItem('listacrosseu-review-mode', '1');
  }, [form, screens, gallery, contact, reviewMode, activeScreen, draftHydrated]);

  const visibleCities = useMemo(() => form.country_id ? cities.filter((city) => city.country?.id === Number(form.country_id)) : cities, [cities, form.country_id]);
  const category = categories.find((item) => item.id === Number(form.category_id));
  const additionalCategories = form.additional_category_ids.map((id) => categories.find((item) => item.id === Number(id))).filter(Boolean) as Option[];
  const country = countries.find((item) => item.id === Number(form.country_id));
  const city = cities.find((item) => item.id === Number(form.city_id));
  const locationLabel = city && country ? `${city.localized_name || city.name}, ${country.localized_name || country.name}` : city?.localized_name || city?.name || country?.localized_name || country?.name || 'City, Country';
  function persistDraftSnapshot(snapshot: DraftSnapshot, nextScreen = snapshot.activeScreen) {
    const persistableScreens = Object.fromEntries(Object.entries(snapshot.screens).map(([key, value]) => [key, { ...value, background_override: value.background_override.startsWith('blob:') ? '' : value.background_override }]));
    const persistableGallery = { ...snapshot.gallery, photos: snapshot.gallery.photos.map((photo) => photo.startsWith('blob:') ? '' : photo), background_override: snapshot.gallery.background_override.startsWith('blob:') ? '' : snapshot.gallery.background_override };
    const persistableContact = { address: snapshot.contact.address, postcode: snapshot.contact.postcode, phone: snapshot.contact.phone, whatsapp: snapshot.contact.whatsapp, public_email: snapshot.contact.public_email, completed: snapshot.contact.completed, skipped: snapshot.contact.skipped, background_override: snapshot.contact.background_override.startsWith('blob:') ? '' : snapshot.contact.background_override };
    const persistable = { ...snapshot.form, account_email: '', logo_file: undefined, background_file: undefined, logo_url: snapshot.form.logo_url.startsWith('blob:') ? '' : snapshot.form.logo_url, background_image: snapshot.form.background_image.startsWith('blob:') ? '' : snapshot.form.background_image, screens: persistableScreens, gallery: persistableGallery, contact: persistableContact, reviewMode: snapshot.reviewMode, activeScreen: nextScreen };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(persistable));
    if (snapshot.reviewMode) sessionStorage.setItem('listacrosseu-review-mode', '1');
  }

  function update(field: keyof FormData, value: string | string[] | number | File) { const next = { ...draftRef.current.form, [field]: value }; if (field === 'country_id') { const selectedCity = cities.find((item) => item.id === Number(next.city_id)); if (selectedCity && selectedCity.country?.id !== Number(value)) next.city_id = ''; } draftRef.current.form = next; setForm(next); setError(''); setDuplicates([]); }
  function uploadLogo(file: File | undefined) { if (!file) return; const preview = objectUrl(logoObjectUrl, file); const next = { ...draftRef.current.form, logo_file: file, logo_url: preview }; draftRef.current.form = next; setLogoPreview(preview); setForm(next); }
  function uploadBackground(file: File | undefined) { if (!file) return; const preview = objectUrl(backgroundObjectUrl, file); const next = { ...draftRef.current.form, background_file: file, background_image: preview }; draftRef.current.form = next; setBackgroundPreview(preview); setForm(next); }
  function uploadScreenBackground(screenKey: TextScreenKey, file: File | undefined) { if (!file) return; if (screenBackgroundUrls.current[screenKey]) URL.revokeObjectURL(screenBackgroundUrls.current[screenKey]); const url = URL.createObjectURL(file); screenBackgroundUrls.current[screenKey] = url; updateScreen(screenKey, 'background_override', url); }
  function removeLogo() { if (logoObjectUrl.current) URL.revokeObjectURL(logoObjectUrl.current); logoObjectUrl.current = ''; setLogoPreview(''); update('logo_url', ''); draftRef.current.form = { ...draftRef.current.form, logo_file: '' }; setForm(draftRef.current.form); }
  function removeBackground() { if (backgroundObjectUrl.current) URL.revokeObjectURL(backgroundObjectUrl.current); backgroundObjectUrl.current = ''; setBackgroundPreview(''); update('background_image', ''); draftRef.current.form = { ...draftRef.current.form, background_file: '' }; setForm(draftRef.current.form); }
  function selectCategory(item: CategoryOption | null) { const next = { ...draftRef.current.form, category_id: item ? String(item.id) : '', category_suggestion: '', additional_category_ids: draftRef.current.form.additional_category_ids.filter((id) => Number(id) !== Number(item?.id)) }; draftRef.current.form = next; setForm(next); }
  function selectAdditional(index: number, item: CategoryOption | null) { const ids = [...draftRef.current.form.additional_category_ids]; if (item && (item.id === Number(draftRef.current.form.category_id) || ids.some((id, itemIndex) => itemIndex !== index && Number(id) === item.id))) return false; if (!item) ids[index] = ''; else ids[index] = String(item.id); const next = { ...draftRef.current.form, additional_category_ids: ids }; draftRef.current.form = next; setForm(next); return true; }

  function businessValidationError(current: FormData) {
    const messages = missingFieldMessages[lang] || missingFieldMessages.en;
    if (!current.name.trim()) return messages.name;
    if (!current.category_id && !current.category_suggestion.trim()) return messages.category;
    if (!current.primary_language) return 'Please select your primary language.';
    if (!current.country_id) return messages.country;
    if (!current.city_id) return messages.city;
    if (!authenticatedEmail && !current.account_email.trim()) return messages.email;
    return '';
  }
  function focusBusinessField(current: FormData) {
    const field = !current.name.trim() ? 'name' : !current.category_id && !current.category_suggestion.trim() ? 'category' : !current.primary_language ? 'primary-language' : !current.country_id ? 'country' : !current.city_id ? 'city' : !authenticatedEmail && !current.account_email.trim() ? 'contact-email' : '';
    if (!field) return;
    const target = document.getElementById(`listing-field-${field}`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    (target?.querySelector('input, select, textarea, button') as HTMLElement | null)?.focus({ preventScroll: true });
  }
  async function continueFromBusiness() {
    const current = draftRef.current.form;
    const missing = businessValidationError(current);
    if (missing) {
      if (process.env.NODE_ENV !== 'production') console.debug('MicroSite validation fields', { name_present: Boolean(current.name.trim()), category_id: current.category_id || null, country_id: current.country_id || null, city_id: current.city_id || null, account_email_present: Boolean(authenticatedEmail || current.account_email.trim()) });
      setError(missing || validationMessage);
      focusBusinessField(current);
      return;
    }
    setError('');
    const params = new URLSearchParams({ name: current.name.trim(), city_id: current.city_id, country_id: current.country_id, website: current.website });
    const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/business-duplicate-check/?${params.toString()}`, { credentials: 'include' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { setError(t.messages.error); return; }
    if (Array.isArray(data.duplicates) && data.duplicates.length) { setDuplicates(data.duplicates); setError(duplicateWarnings[lang] || duplicateWarnings.en); return; }
    navigateWithDraft('about');
  }
  useEffect(() => { const handleBusinessForward = () => { void continueFromBusiness(); }; window.addEventListener('listacrosseu-business-forward', handleBusinessForward); return () => window.removeEventListener('listacrosseu-business-forward', handleBusinessForward); });
  function updateScreen(screenKey: TextScreenKey, field: keyof ScreenDraft, value: string | boolean) { const next = { ...draftRef.current.screens, [screenKey]: { ...draftRef.current.screens[screenKey], [field]: value } }; draftRef.current.screens = next; setScreens(next); }
  function navigateWithDraft(target: DraftSnapshot['activeScreen']) { const next = { ...draftRef.current, activeScreen: target }; draftRef.current = next; persistDraftSnapshot(next, target); setActiveScreen(target); }
  function completeScreen(screenKey: TextScreenKey) { if (screens[screenKey].text.length > 350) { setError('Each section must be 350 characters or fewer.'); return; } updateScreen(screenKey, 'completed', true); updateScreen(screenKey, 'skipped', false); setError(''); navigateWithDraft(screenKey === 'about' ? 'what_we_do' : screenKey === 'what_we_do' ? 'why_choose' : 'photos'); }
  function skipScreen(screenKey: TextScreenKey) { updateScreen(screenKey, 'completed', false); updateScreen(screenKey, 'skipped', true); setError(''); navigateWithDraft(screenKey === 'about' ? 'what_we_do' : screenKey === 'what_we_do' ? 'why_choose' : 'photos'); }
  function uploadGalleryPhoto(index: number, file: File | undefined) { if (!file) return; const url = URL.createObjectURL(file); galleryPhotoUrls.current.push(url); galleryFiles.current[index] = file; const photos = [...draftRef.current.gallery.photos]; if (photos[index]?.startsWith('blob:')) URL.revokeObjectURL(photos[index]); photos[index] = url; const next = { ...draftRef.current.gallery, photos }; draftRef.current.gallery = next; setGallery(next); }
  function removeGalleryPhoto(index: number) { galleryFiles.current[index] = undefined; const photos = [...draftRef.current.gallery.photos]; if (photos[index]?.startsWith('blob:')) URL.revokeObjectURL(photos[index]); photos[index] = ''; const next = { ...draftRef.current.gallery, photos }; draftRef.current.gallery = next; setGallery(next); }
  function completeGallery() { const nextGallery = { ...draftRef.current.gallery, completed: true, skipped: false }; const next = { ...draftRef.current, gallery: nextGallery }; draftRef.current = next; setGallery(nextGallery); navigateWithDraft('contact'); }
  function skipGallery() { const nextGallery = { ...draftRef.current.gallery, completed: false, skipped: true }; const next = { ...draftRef.current, gallery: nextGallery }; draftRef.current = next; setGallery(nextGallery); navigateWithDraft('contact'); }
  function updateContact(field: keyof ContactDraft, value: string | string[]) { const next = { ...draftRef.current.contact, [field]: value }; draftRef.current.contact = next; setContact(next); }
  function completeContact() { const nextContact = { ...draftRef.current.contact, completed: true, skipped: false }; const next = { ...draftRef.current, contact: nextContact, reviewMode: true, activeScreen: 'business' as const }; draftRef.current = next; setContact(nextContact); setReviewMode(true); sessionStorage.setItem('listacrosseu-review-mode', '1'); persistDraftSnapshot(next, 'business'); setActiveScreen('business'); }
  async function submitOnboarding() {
    if (finalSubmitting) return;
    const current = draftRef.current;
    const missing = businessValidationError(current.form);
    if (missing) {
      setError(missing);
      focusBusinessField(current.form);
      return;
    }
    persistDraftSnapshot(current, current.activeScreen);
    setFinalSubmitting(true); setError('');
    const body = new FormData();
    const values: Record<string, string> = {
      name: current.form.name, category_id: current.form.category_id, additional_category_ids: JSON.stringify(current.form.additional_category_ids.filter(Boolean)), business_type: current.form.business_type,
      city_id: current.form.city_id, country_id: current.form.country_id, region: current.form.region, email: current.form.account_email, contact_email: current.contact.public_email,
      description: current.screens.about.text, products: JSON.stringify(current.screens.what_we_do.text ? [current.screens.what_we_do.text] : []), why_text: current.screens.why_choose.text,
      phone: current.contact.phone, whatsapp_number: current.contact.whatsapp, website: current.form.website, address: current.contact.address, address_line1: current.contact.address,
      postal_code: current.contact.postcode, primary_language: current.form.primary_language, languages: JSON.stringify([current.form.primary_language, ...current.form.languages.filter((language) => language !== current.form.primary_language)]), visibility: JSON.stringify(current.form.visibility), category_suggestion: current.form.category_suggestion,
      gallery_images: JSON.stringify(current.gallery.photos.map((photo) => photo.startsWith('blob:') ? '' : photo)),
      onboarding_screens: JSON.stringify(Object.fromEntries(Object.entries(current.screens).map(([key, value]) => [key, { ...value, background_override: '' }]))),
      gallery_state: JSON.stringify({ ...current.gallery, photos: current.gallery.photos.map((photo) => photo.startsWith('blob:') ? '' : photo), background_override: '' }),
      contact_state: JSON.stringify({ ...current.contact, background_override: '' }),
    };
    Object.entries(values).forEach(([key, value]) => body.append(key, value));
    if (current.form.logo_file instanceof File) body.append('logo', current.form.logo_file);
    if (current.form.background_file instanceof File) body.append('background', current.form.background_file);
    galleryFiles.current.forEach((file) => { if (file) body.append('gallery', file); });
    let response: Response;
    try {
      response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/create-business/`, { method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': csrfToken() }, body });
    } catch (reason) {
      if (process.env.NODE_ENV !== 'production') console.error('MicroSite submission network failure', reason);
      setError(t.messages.error); setFinalSubmitting(false); window.dispatchEvent(new CustomEvent('listacrosseu-review-submit-status', { detail: 'error' })); return;
    }
    const responseText = await response.text();
    let data: { detail?: unknown; code?: string; id?: number; email?: string; claim_status?: string } = {};
    try { data = JSON.parse(responseText) as { detail?: unknown; code?: string; id?: number; email?: string; claim_status?: string }; } catch { /* friendly UI handles non-JSON failures */ }
    if (!response.ok) { if (process.env.NODE_ENV !== 'production') console.error('MicroSite submission failed', { status: response.status, body: data }); setError(t.messages.error); setFinalSubmitting(false); window.dispatchEvent(new CustomEvent('listacrosseu-review-submit-status', { detail: 'error' })); return; }
    localStorage.removeItem(DRAFT_KEY); sessionStorage.removeItem(LEGACY_DRAFT_KEY); sessionStorage.removeItem('listacrosseu-review-mode'); setFinalSubmitting(false); window.location.href = data.claim_status === 'verified'
      ? `/${lang}/dashboard${data.id ? `?business=${data.id}` : ''}`
      : `/${lang}/check-email?email=${encodeURIComponent(data.email || current.form.account_email)}`;
  }
  useEffect(() => { const handleReviewSubmit = () => { void submitOnboarding(); }; window.addEventListener('listacrosseu-review-submit', handleReviewSubmit); return () => window.removeEventListener('listacrosseu-review-submit', handleReviewSubmit); });
  const identity = { name: form.name, businessType: form.business_type, category, additionalCategories, location: locationLabel, logoUrl: logoPreview || form.logo_url };
  const screenDefinitions = textScreenCopy[lang] || textScreenCopy.en;
  const activeMenuIndex = activeScreen === 'business' ? 0 : activeScreen === 'about' ? 1 : activeScreen === 'what_we_do' ? 2 : activeScreen === 'why_choose' ? 3 : activeScreen === 'photos' ? 4 : 5;
  const menuStates: MicroSiteMenuState[] = ['business', 'about', 'what_we_do', 'why_choose', 'photos', 'contact'].map((_, index) => {
    if (index === activeMenuIndex) return 'current';
    if (index > activeMenuIndex) return 'future';
    if (reviewMode) return 'completed';
    if (index === 0) return 'completed';
    if (index === 4) return gallery.skipped ? 'skipped' : gallery.completed ? 'completed' : 'future';
    const key = ['about', 'what_we_do', 'why_choose'][index - 1] as TextScreenKey;
    return screens[key]?.skipped ? 'skipped' : screens[key]?.completed ? 'completed' : 'future';
  });
  const navigateToMenuItem = (index: number) => {
    const targets: DraftSnapshot['activeScreen'][] = ['business', 'about', 'what_we_do', 'why_choose', 'photos', 'contact'];
    if (targets[index]) navigateWithDraft(targets[index]);
  };
  if (activeScreen !== 'business') {
    if (activeScreen === 'contact') return <BusinessMicroSiteContactScreen lang={lang} contact={contact} website={form.website} spokenLanguages={form.languages} identity={identity} menuStates={menuStates} onNavigate={navigateToMenuItem} backgroundImage={contact.background_override || backgroundPreview || form.background_image} backgroundControls={<label className="absolute right-0 top-0 z-10 cursor-pointer rounded-full border border-white/25 bg-slate-950/70 px-4 py-2 text-xs font-bold text-white backdrop-blur-sm"><span>{screenCopy.changeBackground}</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; const url = URL.createObjectURL(file); draftRef.current.contact = { ...draftRef.current.contact, background_override: url }; setContact(draftRef.current.contact); }} className="sr-only" /></label>} onChange={(field, value) => updateContact(field, value)} onWebsiteChange={(value) => update('website', value)} onSpokenLanguagesChange={(value) => update('languages', value)} onReview={completeContact} />;
    if (activeScreen === 'photos') return <BusinessMicroSiteGalleryScreen lang={lang} photos={gallery.photos} menuStates={menuStates} onNavigate={navigateToMenuItem} identity={identity} backgroundImage={gallery.background_override || backgroundPreview || form.background_image} backgroundControls={<label className="absolute right-0 top-0 z-10 cursor-pointer rounded-full border border-white/25 bg-slate-950/70 px-4 py-2 text-xs font-bold text-white backdrop-blur-sm"><span>{screenCopy.changeBackground}</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; if (galleryBackgroundUrl.current) URL.revokeObjectURL(galleryBackgroundUrl.current); const url = URL.createObjectURL(file); galleryBackgroundUrl.current = url; setGallery((current) => ({ ...current, background_override: url })); }} className="sr-only" /></label>} onUpload={uploadGalleryPhoto} onRemove={removeGalleryPhoto} onContinue={completeGallery} onSkip={skipGallery} />;
    const definition = screenDefinitions[activeScreen];
    const screenBackground = screens[activeScreen].background_override || backgroundPreview || form.background_image;
    const screenBackgroundControls = <label className="absolute right-0 top-0 z-10 cursor-pointer rounded-full border border-white/25 bg-slate-950/70 px-4 py-2 text-xs font-bold text-white backdrop-blur-sm"><span>{screenCopy.changeBackground}</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => uploadScreenBackground(activeScreen, event.target.files?.[0])} className="sr-only" /></label>;
    return <BusinessMicroSiteTextScreen lang={lang} title={definition.title} prompt={definition.prompt} placeholder={definition.placeholder} activeMenuItem={activeMenuIndex} value={screens[activeScreen].text} backgroundImage={screenBackground} backgroundControls={screenBackgroundControls} identity={identity} menuStates={menuStates} onChange={(value) => updateScreen(activeScreen, 'text', value.slice(0, 350))} onNext={() => completeScreen(activeScreen)} onPrevious={() => navigateWithDraft(activeScreen === 'about' ? 'business' : activeScreen === 'what_we_do' ? 'about' : 'what_we_do')} onSkip={() => skipScreen(activeScreen)} onNavigate={navigateToMenuItem} />;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const current = draftRef.current.form;
    const missing = businessValidationError(current);
    if (missing) { setError(missing || validationMessage); return; }
    setError(''); setDuplicates([]);
    if (form.description.length > DESCRIPTION_MAX_LENGTH) { setError(`${copy.description}: ${DESCRIPTION_MAX_LENGTH} characters maximum.`); return; }
    const payload = { ...current, email: authenticatedEmail || current.account_email, category_id: suggestingCategory ? '' : current.category_id, category_suggestion: suggestingCategory ? current.category_suggestion : '', products: current.products.filter((item) => item.trim()), why_custom_reasons: current.why_custom_reasons.filter((item) => item.trim()) };
    const body = new FormData(); Object.entries(payload).forEach(([key, value]) => { if (key === 'logo_file' || key === 'background_file' || value instanceof File) return; body.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value ?? '')); });
    if (current.logo_file instanceof File) body.append('logo', current.logo_file); if (current.background_file instanceof File) body.append('background', current.background_file);
    const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/create-business/`, { method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': csrfToken() }, body });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 || response.status === 403) { window.location.href = `/${lang}/login?next=${encodeURIComponent(`/${lang}/list-your-business?resume=1${nextAction ? `&next=${nextAction}` : ''}`)}`; return; }
    if (response.status === 409) { setDuplicates(data.duplicates || []); setError(t.messages.error); return; }
    if (!response.ok) { setError(t.messages.error); return; }
    localStorage.removeItem(DRAFT_KEY); sessionStorage.removeItem(LEGACY_DRAFT_KEY); sessionStorage.setItem('listacrosseu-pending-listing', JSON.stringify({ businessId: data.id, email: data.email || form.account_email, pendingToken: data.pending_token || '', next: nextAction, authenticated: data.claim_status === 'verified' }));
    if (data.claim_status === 'verified') { window.location.href = `/${lang}/dashboard?business=${data.id}`; return; }
    window.location.href = `/${lang}/check-email?email=${encodeURIComponent(data.email || form.account_email)}&next=${encodeURIComponent(`/${lang}/dashboard${data.id ? `?business=${data.id}` : ''}`)}`;
  }

  if (loading) return <div className="mx-auto max-w-3xl p-10 text-center text-slate-600"><Loader2 className="mx-auto h-6 w-6 animate-spin" /></div>;

  const additionalCategoryLimit = Math.max(0, categoryAssignmentLimit - (form.category_id ? 1 : 0));
  const additionalCategorySlots = [...form.additional_category_ids, ...Array(additionalCategoryLimit).fill('')].slice(0, additionalCategoryLimit);
  const categoryEditor = <div className="mt-4 grid w-full max-w-4xl gap-3 text-left sm:grid-cols-3"><div id="listing-field-primary-language"><PrimaryLanguageSelect value={form.primary_language} onChange={(value) => update('primary_language', value)} className="text-white" /></div><div id="listing-field-category"><CategoryAutocomplete valueId={form.category_id} selectedCategory={category} onSelect={selectCategory} onSuggest={(term) => { setSuggestingCategory(true); update('category_suggestion', term); }} suggesting={suggestingCategory} suggestionValue={form.category_suggestion} onSuggestionChange={(value) => update('category_suggestion', value)} onCancelSuggestion={() => { setSuggestingCategory(false); update('category_suggestion', ''); }} inputClassName="w-full rounded-lg border border-white/25 bg-slate-950/45 px-3 py-2 text-sm text-white placeholder:text-white/60 outline-none focus:border-blue-300" />{additionalCategorySlots.map((id, index) => <CategoryAutocomplete key={`category-slot-${index}`} valueId={id} selectedCategory={categories.find((item) => item.id === Number(id))} onSelect={(item) => selectAdditional(index, item)} allowSuggest={false} inputClassName="w-full rounded-lg border border-white/25 bg-slate-950/45 px-3 py-2 text-sm text-white placeholder:text-white/60 outline-none focus:border-blue-300" />)}</div></div>;
  const mediaControls = <div className="absolute left-1/2 top-full mt-2 flex -translate-x-1/2 gap-2 whitespace-nowrap"><label className="cursor-pointer rounded-full bg-slate-950/75 px-3 py-1.5 text-xs font-bold text-white"><span>{form.logo_url ? screenCopy.changeLogo : screenCopy.uploadLogo}</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => uploadLogo(event.target.files?.[0])} className="sr-only" /></label>{form.logo_url && <button type="button" onClick={removeLogo} className="rounded-full bg-slate-950/75 px-3 py-1.5 text-xs font-bold text-white">{screenCopy.remove}</button>}</div>;
  const backgroundControls = <div className="absolute right-0 top-0 z-10 flex gap-2"><label className="cursor-pointer rounded-full border border-white/25 bg-slate-950/70 px-4 py-2 text-xs font-bold text-white backdrop-blur-sm"><span>{screenCopy.changeBackground}</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => uploadBackground(event.target.files?.[0])} className="sr-only" /></label>{form.background_image && <button type="button" onClick={removeBackground} className="rounded-full border border-white/25 bg-slate-950/70 px-3 py-2 text-xs font-bold text-white">{screenCopy.remove}</button>}</div>;
  const footerControls = <div className="mt-8 grid w-full max-w-2xl gap-3 text-left sm:grid-cols-3"><label id="listing-field-contact-email" className="sm:col-span-3"><span className="mb-1 block text-xs font-bold uppercase tracking-widest text-white/65">Private contact email</span><input required={!authenticatedEmail} readOnly={Boolean(authenticatedEmail)} type="email" value={form.account_email} onChange={(event) => update('account_email', event.target.value)} placeholder="Account and notification email" className={`w-full rounded-lg border border-white/25 bg-slate-950/40 px-3 py-2 text-center text-sm text-white placeholder:text-white/60 outline-none focus:border-blue-300 ${authenticatedEmail ? 'cursor-not-allowed opacity-80' : ''}`} /></label><label id="listing-field-country"><span className="mb-1 block text-xs font-bold uppercase tracking-widest text-white/65">{screenCopy.country}</span><select required value={form.country_id} onChange={(event) => update('country_id', event.target.value)} className="w-full rounded-lg border border-white/25 bg-slate-950/40 px-3 py-2 text-sm text-white outline-none focus:border-blue-300"><option value="" className="text-slate-900">{screenCopy.selectCountry}</option>{countries.map((item) => <option key={item.id} value={item.id} className="text-slate-900">{item.localized_name || item.name}</option>)}</select></label><label id="listing-field-city"><span className="mb-1 block text-xs font-bold uppercase tracking-widest text-white/65">{screenCopy.city}</span><select required value={form.city_id} onChange={(event) => update('city_id', event.target.value)} className="w-full rounded-lg border border-white/25 bg-slate-950/40 px-3 py-2 text-sm text-white outline-none focus:border-blue-300"><option value="" className="text-slate-900">{screenCopy.selectCity}</option>{visibleCities.map((item) => <option key={item.id} value={item.id} className="text-slate-900">{item.localized_name || item.name}</option>)}</select></label><label><span className="mb-1 block text-xs font-bold uppercase tracking-widest text-white/65">{screenCopy.region}</span><input value={form.region} onChange={(event) => update('region', event.target.value)} placeholder={screenCopy.optional} className="w-full rounded-lg border border-white/25 bg-slate-950/40 px-3 py-2 text-sm text-white placeholder:text-white/60 outline-none focus:border-blue-300" /></label></div>;

  return <main className="w-full"><form onSubmit={submit} className="w-full"><BusinessMicroSiteExample category={category} additionalCategories={additionalCategories} businessName={form.name} businessType={form.business_type} locationLabel={locationLabel} cityName={city?.localized_name || city?.name} countryName={country?.localized_name || country?.name} countryCode={country?.code} backgroundImage={backgroundPreview || form.background_image} logoUrl={logoPreview || form.logo_url} lang={lang} activeMenuItem={0} editable showBusinessType={false} categoryEditor={categoryEditor} mediaControls={mediaControls} backgroundControls={backgroundControls} footerControls={footerControls} spokenLanguages={form.languages} onSpokenLanguagesChange={(value) => update('languages', value)} website={form.website} onWebsiteChange={(value) => update('website', value)} onBusinessNameChange={(value) => update('name', value)} onBusinessTypeChange={(value) => update('business_type', value)} accentColor={form.accent_color} overlayColor={form.overlay_color} overlayOpacity={form.overlay_opacity} forwardLabel={screenCopy.continueToAbout} onForward={() => { void continueFromBusiness(); }} />{error && <div className="mx-auto mt-4 max-w-5xl rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"><p>{error}</p>{duplicates.length > 0 && <div className="mt-3 space-y-2">{duplicates.map((item) => <a key={item.canonical_path} href={item.canonical_path} className="block font-semibold underline">{item.name} {copy.duplicateClaim}</a>)}</div>}</div>}</form></main>;
}
