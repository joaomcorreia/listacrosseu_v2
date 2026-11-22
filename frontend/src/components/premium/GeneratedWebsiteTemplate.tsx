'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Eye, EyeOff } from 'lucide-react';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';
import { generatedWebsiteHostUrl } from '@/lib/env.public';
import InlineEditable from './InlineEditable';
import ClassicBusinessAbout from './ClassicBusinessAbout';
import ServiceProTemplate from './ServiceProTemplate';
import GeneratedWebsiteContactForm from './GeneratedWebsiteContactForm';
import GeneratedWebsiteSettingsPanel from './GeneratedWebsiteSettingsPanel';
import GeneratedHeroSlider from './GeneratedHeroSlider';
import ClassicBusinessVariantSelector from './ClassicBusinessVariantSelector';
import SectionDesignSelector from './SectionDesignSelector';
import GeneratedWebsiteAppearanceControls from './GeneratedWebsiteAppearanceControls';
import { GeneratedWebsiteAppearanceLayer, normalizeAppearance } from './GeneratedWebsiteAppearance';
import GeneratedWebsiteNavigation, { type GeneratedWebsiteNavigationLink } from './GeneratedWebsiteNavigation';
import { getLocalizedGeneratedPage, getLocalizedWebsiteView, localizedContentFor, normalizeWebsiteLanguageConfig, SUPPORTED_GENERATED_WEBSITE_LANGUAGES, type GeneratedWebsite, type GeneratedWebsitePage, type SupportedLang } from './generated-page-schema';
import { CLASSIC_BUSINESS_VARIANTS, resolveGeneratedTemplateFamily, resolveGeneratedTemplateId, resolveGeneratedTemplateVariant } from './generated-page-registry';
import { resolveGeneratedSectionDesign, resolveGeneratedSectionWidth, resolveStoredSectionDesign, sectionDesignOptions } from './generated-section-design-registry';
import { getGeneratedWebsiteUiCopy } from '@/i18n/translations';
import { normalizeUserUrl, userLinkAttributes } from '@/components/UserSuppliedLink';
import { useGeneratedWebsiteEditor } from './GeneratedWebsiteEditorController';
import GeneratedWebsiteSectionTabs, { GENERATED_WEBSITE_EDITOR_SECTIONS, type GeneratedWebsiteEditorSectionId } from './GeneratedWebsiteSectionTabs';

export type { GeneratedWebsite } from './generated-page-schema';

const PALETTES = [
  ['#2563eb', '#0f172a'], ['#0f766e', '#102a2a'], ['#b45309', '#2a1a0f'], ['#be123c', '#2a1018'],
  ['#7c3aed', '#1e1633'], ['#15803d', '#102719'], ['#c2410c', '#29150d'], ['#334155', '#111827'],
];
const DEFAULT_ABOUT_BACKGROUND = '#f8fafc';
const ABOUT_BACKGROUND_CHOICES = ['#f8fafc', '#f1f5f9', '#fff7ed', '#f0fdf4', '#eff6ff', '#faf5ff'];

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const SOCIAL_NETWORKS = ['facebook', 'instagram', 'linkedin', 'tiktok', 'youtube', 'x', 'whatsapp'] as const;
const GENERATED_WEBSITE_EDITOR_SECTION_IDS = new Set<GeneratedWebsiteEditorSectionId>(GENERATED_WEBSITE_EDITOR_SECTIONS.map((section) => section.id));
const GENERATED_WEBSITE_EDITOR_SECTION_LABELS = Object.fromEntries(GENERATED_WEBSITE_EDITOR_SECTIONS.map((section) => [section.id, section.label])) as Record<GeneratedWebsiteEditorSectionId, string>;

function normalizeHex(value: string) { return value.trim().toLowerCase(); }
function relativeLuminance(hex: string) {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255).map((value) => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
function contrastRatio(first: string, second: string) {
  const light = Math.max(relativeLuminance(first), relativeLuminance(second));
  const dark = Math.min(relativeLuminance(first), relativeLuminance(second));
  return (light + 0.05) / (dark + 0.05);
}

export default function GeneratedWebsiteTemplate({ initial, businessId, lang, readOnly = false, privatePreview = false, activePage = 'home' }: { initial: GeneratedWebsite; businessId: string; lang: string; readOnly?: boolean; privatePreview?: boolean; activePage?: GeneratedWebsitePage }) {
  const { draft, setDraft, dirty, markDirty, activeLanguage, setActiveLanguage, updateSection, updateWebsiteConfig, updateContact: updateSharedContact, updateAppearance, updateSettings, updateTheme: updateSharedTheme, updateSectionDesign: updateSharedSectionDesign, requestSuggestion, generatePages: generateSharedPages, uploadMedia, saving: sharedSaving, notice: sharedNotice, error: sharedError, setNotice, saveDraft: saveWebsite, publish: publishWebsite } = useGeneratedWebsiteEditor();
  const saving = sharedSaving;
  const notice = sharedNotice;
  const [showAppearance, setShowAppearance] = useState(false);
  const [editorPanelOpen, setEditorPanelOpen] = useState(true);
  const [editorEnabled, setEditorEnabled] = useState(!readOnly);
  const [activeField, setActiveField] = useState<string | null>(null);
  const [primaryInput, setPrimaryInput] = useState(initial.website.theme.primary);
  const [darkInput, setDarkInput] = useState(initial.website.theme.dark);
  const [colorError, setColorError] = useState('');
  const [activeEditorSection, setActiveEditorSection] = useState<GeneratedWebsiteEditorSectionId>('hero');
  const [aiSuggestionsAvailable, setAiSuggestionsAvailable] = useState(false);
  const uiCopy = getGeneratedWebsiteUiCopy(lang);

  const localizedView = getLocalizedWebsiteView(draft.website, activeLanguage);
  const site = localizedView.website;
  const languageConfig = localizedView.config;
  const attributionEligible = Boolean(site.entitlement?.attribution_visibility_unlocked);
  const attributionVisible = attributionEligible ? site.settings?.attribution_visible !== false : true;
  const primary = site.theme.primary;
  const dark = site.theme.dark;
  const sections = site.sections;
  const contact = site.contact || { phone: '', whatsapp: '', email: '', website: '', visibility: { phone: true, whatsapp: true, email: true, website: true, address: true } };
  const contactVisibility = { phone: true, whatsapp: true, email: true, website: true, address: true, ...(contact.visibility || {}) };
  const content = site.content || { tagline: sections.hero.tagline, description: sections.about.text, logo: '', hero_image: sections.hero.image, category: '', services: sections.services.items, contact: { ...contact, ...sections.contact }, gallery: sections.gallery.items };
  const whyChoose = sections.why_choose || { enabled: false, title: 'Why choose us', text: '' };
  const gallery = sections.gallery || { enabled: false, title: 'Gallery', items: [] };
  const aboutImage = sections.about.image || gallery.items.find(Boolean) || '';
  const aboutSecondaryImage = sections.about.secondary_image || gallery.items.filter(Boolean)[1] || '';
  const openingHours = sections.opening_hours || { enabled: false, title: 'Opening Hours', items: [] };
  const faq = sections.faq || { enabled: false, title: 'Frequently Asked Questions', items: [] };
  const appearance = normalizeAppearance(site.appearance);
  const review = site.review || { required_sections: ['hero', 'about', 'services', 'contact'], confirmed_sections: [], homepage_confirmed: false, confirmed_languages: {} };
  const services = sections.services.items.filter((item) => typeof item === 'string' ? item.trim() : Boolean(item.name?.trim() && !item.private_placeholder));
  const heroImage = sections.hero.image || content.hero_image;
  const heroOverlay = Math.min(0.9, Math.max(0.35, Number(sections.hero.overlay ?? 0.75)));
  const heroImagePosition = sections.hero.image_position || 'center';
  const foodBusiness = /restaurant|cafe|cafÃ©|bakery|bar|food|pizza/i.test(String(content.category || ''));

  useEffect(() => {
    if (readOnly || typeof window === 'undefined') return;
    setEditorPanelOpen(window.localStorage.getItem(`generated-website-editor-collapsed:${businessId}`) !== '1');
    const storedSection = window.localStorage.getItem(`generated-website-editor-section:${businessId}`) as GeneratedWebsiteEditorSectionId | null;
    if (storedSection && GENERATED_WEBSITE_EDITOR_SECTION_IDS.has(storedSection)) setActiveEditorSection(storedSection);
  }, [businessId, readOnly]);

  useEffect(() => {
    if (readOnly) return;
    fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/ai-capabilities/`, { credentials: 'include' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => setAiSuggestionsAvailable(Boolean(data?.suggestions)))
      .catch(() => setAiSuggestionsAvailable(false));
  }, [readOnly]);

  useEffect(() => {
    if (readOnly || typeof window === 'undefined' || !dirty) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving);
  }, [dirty, readOnly]);

  function toggleEditorPanel() {
    setEditorPanelOpen((open) => {
      const next = !open;
      if (typeof window !== 'undefined') window.localStorage.setItem(`generated-website-editor-collapsed:${businessId}`, next ? '0' : '1');
      return next;
    });
  }
  // Draft and localized update mechanics are provided by the shared editor controller.

  function updateSectionDesign(section: 'hero' | 'about' | 'services', design: string) {
    updateSharedSectionDesign(section, design);
  }

  async function generatePages() {
    await generateSharedPages();
  }

  function updatePlan(plan: 'one_language' | 'four_languages') {
    setDraft((current) => ({ ...current, website: { ...current.website, selected_plan: plan } }));
    markDirty();
  }

  function updateLanguageConfig(patch: Partial<{ primary: SupportedLang; additional: SupportedLang[]; max_count: 1 | 4 }>) {
    setDraft((current) => {
      const next = normalizeWebsiteLanguageConfig({ ...languageConfig, ...patch }, languageConfig.primary);
      return { ...current, website: { ...current.website, language_config: next, localized: localizedContentFor(current.website) } };
    });
    if (patch.primary && ![languageConfig.primary, ...languageConfig.additional].includes(activeLanguage)) setActiveLanguage(patch.primary);
    markDirty();
  }

  function updateContact(field: 'eyebrow' | 'title' | 'message' | 'phone' | 'whatsapp' | 'email' | 'website', value: string) {
    updateSharedContact(field, value, activeLanguage);
    markDirty();
  }

  function toggleContactVisibility(field: 'phone' | 'whatsapp' | 'email' | 'website' | 'address') {
    setDraft((current) => ({
      ...current,
      website: {
        ...current.website,
        contact: {
          ...current.website.contact,
          visibility: { ...current.website.contact.visibility, [field]: !contactVisibility[field] },
        },
      },
    }));
    markDirty();
  }

  function updateTheme(key: 'primary' | 'dark', value: string) {
    const normalized = normalizeHex(value);
    if (!HEX_COLOR.test(normalized)) return;
    if (contrastRatio(normalized, '#ffffff') < 4.5) {
      setColorError(uiCopy.colorContrast);
      return;
    }
    updateSharedTheme(key, normalized);
    if (key === 'primary') setPrimaryInput(normalized); else setDarkInput(normalized);
    setColorError(''); markDirty();
  }

  function updateCustomColor(key: 'primary' | 'dark', value: string) {
    if (key === 'primary') setPrimaryInput(value); else setDarkInput(value);
    const normalized = normalizeHex(value);
    if (!HEX_COLOR.test(normalized)) { setColorError(uiCopy.invalidColor); return; }
    updateTheme(key, normalized);
  }

  function updateFaq(index: number, key: 'question' | 'answer', value: string) {
    const items = faq.items.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item);
    updateSection('faq', { items });
  }

  function addFaq() { updateSection('faq', { enabled: true, items: [...faq.items, { question: '', answer: '' }] }); }
  function removeFaq(index: number) { updateSection('faq', { items: faq.items.filter((_, itemIndex) => itemIndex !== index) }); }
  function updateGalleryImage(index: number, value: string) { updateSection('gallery', { items: gallery.items.map((item, itemIndex) => itemIndex === index ? value : item) }); }
  function addGalleryImage() { updateSection('gallery', { enabled: true, items: [...gallery.items, ''] }); }
  function removeGalleryImage(index: number) { updateSection('gallery', { items: gallery.items.filter((_, itemIndex) => itemIndex !== index) }); }
  function updateOpeningHour(index: number, key: 'day' | 'hours', value: string) {
    updateSection('opening_hours', { items: openingHours.items.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item) });
  }
  function addOpeningHour() { updateSection('opening_hours', { enabled: true, items: [...openingHours.items, { day: '', hours: '' }] }); }
  function removeOpeningHour(index: number) { updateSection('opening_hours', { items: openingHours.items.filter((_, itemIndex) => itemIndex !== index) }); }

  function toggleAttribution() {
    if (!attributionEligible) {
      setNotice(uiCopy.hiddenAfterPaidMonth);
      return;
    }
    updateSettings({ attribution_visible: !attributionVisible });
  }

  function resetSuggested() { updateTheme('primary', initial.website.theme.primary); updateTheme('dark', initial.website.theme.dark); }
  function resetPageBackground() { updateSection('about', { background_color: DEFAULT_ABOUT_BACKGROUND }); }

  function isAiSuggestableField(fieldId: string) {
    return ['hero.title', 'hero.tagline', 'hero.cta_label', 'about.eyebrow', 'about.title', 'about.intro', 'about.text', 'about.cta_label', 'services.eyebrow', 'services.title', 'why_choose.title', 'why_choose.text', 'gallery.title', 'opening_hours.title', 'faq.title', 'contact.eyebrow', 'contact.title', 'contact.message', 'contact.location_label', 'contact.location_title', 'contact.location_intro'].includes(fieldId)
      || /^hero\.slides\.\d+\.(title|tagline|cta_label)$/.test(fieldId)
      || /^about\.features\.\d+\.(title|description)$/.test(fieldId)
      || /^services\.\d+\.(name|description)$/.test(fieldId)
      || /^faq\.\d+\.(question|answer)$/.test(fieldId);
  }

  function suggestionSectionContext(fieldId: string) {
    const sectionName = fieldId.split('.')[0];
    const section = (site.sections as Record<string, unknown>)[sectionName] as Record<string, unknown> | undefined;
    if (!section) return undefined;
    return {
      title: typeof section.title === 'string' ? section.title : undefined,
      content: typeof section.text === 'string' ? section.text : typeof section.message === 'string' ? section.message : undefined,
      items: Array.isArray(section.items) ? section.items : undefined,
    };
  }

  async function requestFieldSuggestion(fieldId: string, currentValue: string, direction?: 'shorter' | 'longer') {
    return requestSuggestion(fieldId, currentValue, activeLanguage, direction, suggestionSectionContext(fieldId));
  }

  async function requestPublish() { await publishWebsite(); }

  async function saveDraft() { await saveWebsite(); }

  function openStandalonePreview() {
    const previewUrl = (draft as GeneratedWebsite).preview_url;
    const parsed = previewUrl ? new URL(previewUrl, window.location.origin) : null;
    const query = parsed?.search || '';
    const target = generatedWebsiteHostUrl(site.website_slug, `/${query}`);
    window.open(target, '_blank', 'noopener,noreferrer');
  }

  const activeSectionForField = (fieldId: string): GeneratedWebsiteEditorSectionId => {
    if (fieldId.startsWith('contact.location')) return 'location';
    return (fieldId.split('.')[0] || 'hero') as GeneratedWebsiteEditorSectionId;
  };
  const sectionEditing = (section: GeneratedWebsiteEditorSectionId) => editorEnabled && (!privatePreview || activeEditorSection === section);
  const editable = (fieldId: string, value: string, onChange: (value: string) => void, className = '', as: 'span' | 'p' | 'h1' | 'h2' | 'h3' = 'span', multiline = false) => editorEnabled && (!privatePreview || activeSectionForField(fieldId) === activeEditorSection) ? (
    <><InlineEditable as={as} value={value} fieldId={fieldId} activeField={activeField} onSelect={setActiveField} onChange={onChange} className={className} multiline={multiline} onSuggest={isAiSuggestableField(fieldId) ? () => requestFieldSuggestion(fieldId, value) : undefined} aiAvailable={aiSuggestionsAvailable} /></>
  ) : <span className={className}>{value}</span>;

  const contactRow = (field: 'phone' | 'whatsapp' | 'email' | 'website', label: string, fallback: string) => {
    const value = contact[field] || '';
    if (readOnly && (!contactVisibility[field] || !value)) return null;
    return <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3 last:border-0"><div className="min-w-0">{editable(`contact.${field}`, value || fallback, (next) => updateContact(field, next), 'block truncate text-sm text-white/85', 'p')}</div>{sectionEditing('contact') && !readOnly && <button type="button" onClick={() => toggleContactVisibility(field)} aria-label={`${contactVisibility[field] ? uiCopy.hide : uiCopy.show} ${label}`} className="shrink-0 rounded p-1 text-white/70 hover:bg-white/10">{contactVisibility[field] ? <Eye size={16} /> : <EyeOff size={16} />}</button>}</div>;
  };

  const addressValue = [sections.contact.address, sections.contact.city, sections.contact.region, sections.contact.country].filter(Boolean).join(', ');
  const addressRow = (!readOnly || (contactVisibility.address && addressValue)) ? <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3"><p className="text-sm text-white/85">{addressValue || (privatePreview ? uiCopy.addBusinessAddress : '')}</p>{sectionEditing('location') && !readOnly && <button type="button" onClick={() => toggleContactVisibility('address')} aria-label={`${contactVisibility.address ? uiCopy.hide : uiCopy.show} ${uiCopy.location}`} className="shrink-0 rounded p-1 text-white/70 hover:bg-white/10">{contactVisibility.address ? <Eye size={16} /> : <EyeOff size={16} />}</button>}</div> : null;

  const targetText = site.service_area || site.target_location || [site.target_city, site.target_region, site.target_country].filter(Boolean).join(', ');
  const publicFaqs = faq.items.filter((item) => item.question?.trim() && item.answer?.trim());
  const publicHours = openingHours.items.filter((item) => item.day?.trim() && item.hours?.trim());
  const socialLinks = site.social_links || {};
  const heroSlides = sections.hero.slides?.length ? sections.hero.slides : [{ enabled: true, title: sections.hero.title, tagline: sections.hero.tagline, cta_label: sections.hero.cta_label, order: 0 }];
  const location = site.location || { address: [sections.contact.address, sections.contact.city, sections.contact.region, sections.contact.country].filter(Boolean).join(', '), latitude: null, longitude: null, map_enabled: true, directions_enabled: true };
  const mapQuery = location.latitude != null && location.longitude != null ? `${location.latitude},${location.longitude}` : location.address;
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(mapQuery || addressValue)}`;
  const previewToken = draft.preview_url ? new URL(draft.preview_url, 'http://local.invalid').searchParams.get('preview_token') || undefined : undefined;
  const page = activePage;
  const pageHref = (nextPage: GeneratedWebsitePage) => privatePreview ? `/${lang}/premium-preview?business=${businessId}&page=${nextPage}` : `/${lang}/generated/${site.website_slug}${nextPage === 'home' ? '' : `/${nextPage}`}`;
  const generatedPages = site.pages || {};
  const currentPage = getLocalizedGeneratedPage(site, activeLanguage, page);
  const pageLinks: Array<{ id: GeneratedWebsitePage; label: string; available: boolean }> = [
    { id: 'home', label: uiCopy.home, available: true },
    { id: 'about', label: uiCopy.about, available: Boolean(generatedPages.about?.enabled) },
    { id: 'services', label: uiCopy.services, available: Boolean(generatedPages.services?.enabled) },
    { id: 'menu', label: 'Menu', available: Boolean(generatedPages.menu?.enabled) },
    { id: 'gallery', label: uiCopy.gallery, available: Boolean(generatedPages.gallery?.enabled) },
    { id: 'projects', label: 'Projects', available: Boolean(generatedPages.projects?.enabled) },
    { id: 'faq', label: 'FAQ', available: Boolean(generatedPages.faq?.enabled) },
    { id: 'contact', label: uiCopy.contact, available: Boolean(generatedPages.contact?.enabled) },
  ];
  const navigationLinks: GeneratedWebsiteNavigationLink[] = pageLinks.map((item) => ({ ...item, label: item.id === 'home' ? item.label : String(getLocalizedGeneratedPage(site, activeLanguage, item.id).title || item.label), href: pageHref(item.id) }));
  const languageControl = languageConfig.additional.length > 0 ? <label className="text-xs font-bold"><span className="sr-only">Language</span><select value={activeLanguage} onChange={(event) => setActiveLanguage(event.target.value as SupportedLang)} className="rounded border border-current/30 bg-transparent px-2 py-1 text-xs"><option value={languageConfig.primary}>{languageConfig.primary.toUpperCase()}</option>{languageConfig.additional.map((code) => <option key={code} value={code}>{code.toUpperCase()}</option>)}</select></label> : undefined;
  const supplementaryLinks = SOCIAL_NETWORKS.map((network) => ({ label: network === 'x' ? 'X' : network, href: normalizeUserUrl(socialLinks[network] as string) })).filter((link): link is { label: string; href: string } => Boolean(link.href));
  const socialLinkElements = supplementaryLinks.map((link) => <a key={link.label} href={link.href} {...userLinkAttributes(link.href)} className="rounded-full border border-white/25 px-3 py-1.5 text-xs font-bold capitalize text-white/85 hover:border-white/60 hover:text-white">{link.label}</a>);
  const contactHref = generatedPages.contact?.enabled ? pageHref('contact') : pageHref('home') + '#contact';
  const classicVariant = resolveGeneratedTemplateVariant(draft.template_variant);
  const classicLayout = CLASSIC_BUSINESS_VARIANTS[classicVariant];
  const templateId = resolveGeneratedTemplateId(draft.template_id);
  const sectionDesigns = {
    hero: resolveStoredSectionDesign('hero', draft.website.section_designs, templateId, classicVariant),
    about: resolveStoredSectionDesign('about', draft.website.section_designs, templateId, classicVariant),
    services: resolveStoredSectionDesign('services', draft.website.section_designs, templateId, classicVariant),
  };

  function selectEditorSection(section: GeneratedWebsiteEditorSectionId) {
    setActiveEditorSection(section);
    if (typeof window !== 'undefined') window.localStorage.setItem(`generated-website-editor-section:${businessId}`, section);
  }
  const aboutWidth = resolveGeneratedSectionWidth('about', { about: sections.about.layout_width }, templateId, classicVariant, sectionDesigns.about);

  if (resolveGeneratedTemplateFamily(draft.template_id) === 'service-pro') {
    return <ServiceProTemplate initial={draft} businessId={businessId} lang={lang} readOnly={readOnly} privatePreview={privatePreview} activePage={activePage} />;
  }

  const pageBackground = sections.about.background_color || DEFAULT_ABOUT_BACKGROUND;

  return <GeneratedWebsiteAppearanceLayer website={draft} page={page}><div data-business-renderer={process.env.NODE_ENV !== 'production' ? 'premium-generated' : undefined} data-generated-page={page} data-classic-variant={classicVariant} data-classic-layout={classicLayout.description} data-section-hero-design={`${sectionDesigns.hero.family}/${sectionDesigns.hero.id}`} data-section-about-design={`${sectionDesigns.about.family}/${sectionDesigns.about.id}`} data-section-services-design={`${sectionDesigns.services.family}/${sectionDesigns.services.id}`} className={`min-h-screen overflow-x-clip text-slate-900 ${site.effects?.reveal ? 'generated-page-reveal' : ''}`} style={{ backgroundColor: pageBackground }} onClick={() => setActiveField(null)}>
    {editorEnabled && !readOnly && <GeneratedWebsiteSettingsPanel lang={lang} socialLinks={socialLinks} location={location} contactForm={site.contact_form || { enabled: true }} heroSlides={heroSlides} heroMode={sections.hero.mode} onHeroModeChange={(mode) => updateSection('hero', { mode })} onSocialChange={(next) => updateWebsiteConfig('social_links', next)} onLocationChange={(next) => updateWebsiteConfig('location', next)} onContactFormChange={(next) => updateWebsiteConfig('contact_form', next)} onSlidesChange={(next) => updateSection('hero', { slides: next })}>
      <div className="space-y-3 border-b border-slate-200 pb-4">
        <ClassicBusinessVariantSelector selected={classicVariant} primary={primary} onSelect={(next) => { const preset = { hero: resolveGeneratedSectionDesign('hero', 'classic-business', next), about: resolveGeneratedSectionDesign('about', 'classic-business', next), services: resolveGeneratedSectionDesign('services', 'classic-business', next) }; setDraft((current) => ({ ...current, template_id: 'classic-business', template_variant: next, website: { ...current.website, section_designs: { hero: `${preset.hero.family}/${preset.hero.id}`, about: `${preset.about.family}/${preset.about.id}`, services: `${preset.services.family}/${preset.services.id}` } } })); markDirty(); }} />
        <label className="block text-xs font-semibold text-slate-700">{uiCopy.previewPlan}<select value={site.selected_plan || 'one_language'} onChange={(event) => updatePlan(event.target.value as 'one_language' | 'four_languages')} className="mt-1 w-full rounded border border-violet-200 bg-white px-2 py-2 text-xs"><option value="one_language">{uiCopy.oneLanguage}</option><option value="four_languages">{uiCopy.upToFourLanguages}</option></select><span className="mt-1 block text-[11px] font-normal text-slate-600">{uiCopy.launchPriceNote}</span></label>
        <div className="border-t border-slate-200 pt-3">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{uiCopy.appearance}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-700">{uiCopy.pageBackgroundColor}</span>
            {ABOUT_BACKGROUND_CHOICES.map((color) => <button key={color} type="button" aria-label={`${uiCopy.pageBackgroundColor}: ${color}`} onClick={() => updateSection('about', { background_color: color })} className={`h-8 w-8 rounded-full border-2 border-white ring-1 ring-slate-300 ${pageBackground === color ? 'ring-2 ring-slate-900' : ''}`} style={{ backgroundColor: color }} />)}
            <button type="button" onClick={resetPageBackground} className="text-xs font-bold text-slate-600 underline">{uiCopy.resetPageBackground}</button>
          </div>
          <div className="mt-3">{page === 'home' ? <GeneratedWebsiteSectionTabs activeSection={activeEditorSection} onChange={selectEditorSection}><div className="space-y-3"><div className="rounded border border-slate-200 bg-slate-50 p-2"><p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Content</p><p className="mt-1 text-xs text-slate-600">Edit {GENERATED_WEBSITE_EDITOR_SECTION_LABELS[activeEditorSection].toLowerCase()} directly in the preview.</p></div><div><p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Design &amp; Effects</p><div className="mt-2"><GeneratedWebsiteAppearanceControls appearance={appearance} page={page} section={activeEditorSection as any} onChange={updateAppearance} onUpload={(target, file) => uploadMedia(target, file)} /></div></div></div></GeneratedWebsiteSectionTabs> : <GeneratedWebsiteAppearanceControls appearance={appearance} page={page} onChange={updateAppearance} onUpload={(target, file) => uploadMedia(target, file)} />}</div>
        </div>
      </div>
    </GeneratedWebsiteSettingsPanel>}
    {sectionEditing('hero') && <div className="mx-auto mb-4 max-w-4xl"><SectionDesignSelector sectionLabel={uiCopy.hero} selected={sectionDesigns.hero} options={sectionDesignOptions('hero').filter((option) => option.family === 'classic-business')} onSelect={(design) => updateSectionDesign('hero', `${design.family}/${design.id}`)} /></div>}
     {aboutWidth === 'full' && <style>{'#about > div { max-width: none; }'}</style>}
     <GeneratedWebsiteNavigation businessName={draft.business_name} logo={content.logo} links={navigationLinks} activePage={page} homeHref={pageHref('home')} contactHref={contactHref} contactLabel={uiCopy.contact} primary={primary} homepage={page === 'home'} previewMode={privatePreview} languageControl={languageControl} supplementaryLinks={supplementaryLinks} />
    <main id="top">
      {page !== 'home' && currentPage.enabled && <section id="page-intro" className="mx-auto max-w-4xl px-5 py-12 text-center"><h1 className="text-4xl font-black text-slate-900">{currentPage.title}</h1>{currentPage.intro && <p className="mx-auto mt-4 max-w-3xl whitespace-pre-line text-lg leading-8 text-slate-600">{currentPage.intro}</p>}</section>}
      <section className="relative overflow-hidden px-5 py-24 text-white sm:py-32" style={{ backgroundColor: dark, backgroundImage: heroImage ? `linear-gradient(90deg, ${dark}${Math.round(heroOverlay * 255).toString(16).padStart(2, '0')}, ${dark}${Math.round(heroOverlay * 0.55 * 255).toString(16).padStart(2, '0')}), url(${heroImage})` : `linear-gradient(135deg, ${dark}, ${primary}99)`, backgroundPosition: heroImagePosition, backgroundSize: 'cover' }}>
        {sectionDesigns.hero.id === '2' && heroImage && <div className="classic-variant-hero-image" aria-hidden="true" style={{ backgroundImage: `url(${heroImage})`, backgroundPosition: heroImagePosition }} />}
    <GeneratedHeroSlider mode={sections.hero.mode} slides={heroSlides} primary={primary} renderSlide={(slide, index) => <div className="generated-hero-slide mx-auto max-w-4xl text-center">{editable(`hero.slides.${index}.title`, slide.title || sections.hero.title, (value) => { const next = [...heroSlides]; next[index] = { ...next[index], title: value }; updateSection('hero', { slides: next }); }, 'mt-5 text-4xl font-black tracking-tight sm:text-6xl', 'h1')}{editable(`hero.slides.${index}.tagline`, slide.tagline || '', (value) => { const next = [...heroSlides]; next[index] = { ...next[index], tagline: value }; updateSection('hero', { slides: next }); }, 'mx-auto mt-6 max-w-2xl text-base leading-7 text-white/80 sm:text-lg', 'p', true)}{targetText && <p className="mx-auto mt-4 max-w-2xl text-sm font-semibold text-white/80">Serving {targetText}</p>}<div className="mt-8 flex flex-wrap justify-center gap-3"><a href={normalizeUserUrl(editorEnabled ? undefined : (slide.cta_href || '#contact')) || undefined} {...userLinkAttributes(editorEnabled ? undefined : (slide.cta_href || '#contact'))} onClick={(event) => { if (editorEnabled) event.preventDefault(); }} className="inline-flex rounded-full px-6 py-3 text-sm font-bold text-white shadow-lg" style={{ backgroundColor: primary }}>{editable(`hero.slides.${index}.cta_label`, slide.cta_label || 'Get in touch', (value) => { const next = [...heroSlides]; next[index] = { ...next[index], cta_label: value }; updateSection('hero', { slides: next }); }, '', 'span')}</a>{sections.hero.secondary_cta_label && <a href="#about" className="inline-flex rounded-full border border-white/60 px-6 py-3 text-sm font-bold text-white">{sections.hero.secondary_cta_label}</a>}</div></div>} />
        <div className="generated-hero-legacy mx-auto max-w-4xl text-center">
          {editable('hero.title', sections.hero.title, (value) => updateSection('hero', { title: value }), 'mt-5 text-4xl font-black tracking-tight sm:text-6xl', 'h1')}
          {(sections.hero.tagline || privatePreview) && editable('hero.tagline', sections.hero.tagline || 'Add supporting text', (value) => updateSection('hero', { tagline: value }), 'mx-auto mt-6 max-w-2xl text-base leading-7 text-white/80 sm:text-lg', 'p', true)}
          {targetText && <p className="mx-auto mt-4 max-w-2xl text-sm font-semibold text-white/80">Serving {targetText}</p>}
          <a href={editorEnabled ? undefined : '#contact'} onClick={(event) => { if (editorEnabled) event.preventDefault(); }} className="mt-8 inline-flex rounded-full px-6 py-3 text-sm font-bold text-white shadow-lg" style={{ backgroundColor: primary }}>{editable('hero.cta_label', sections.hero.cta_label || 'Get in touch', (value) => updateSection('hero', { cta_label: value }), '', 'span')}</a>
        </div>
      </section>

      {(sections.about.enabled && (sections.about.intro || sections.about.text || sections.about.title || sections.about.image || (Array.isArray(sections.about.features) && sections.about.features.length > 0)) || privatePreview) && <section id="about" className="px-5 py-16 text-slate-900 sm:py-20"><div className="mx-auto max-w-[1240px]">{sectionEditing('about') && <SectionDesignSelector sectionLabel={uiCopy.about} selected={sectionDesigns.about} selectedWidth={sections.about.layout_width} defaultWidth={sectionDesigns.about.defaultWidth} onWidthChange={(width) => updateSection('about', { layout_width: width })} options={sectionDesignOptions('about').filter((option) => option.family === 'classic-business' && (option.id === 'default' || option.id === '2'))} onSelect={(design) => updateSectionDesign('about', `${design.family}/${design.id}`)} />}<ClassicBusinessAbout about={sections.about} mainImage={aboutImage} secondaryImage={aboutSecondaryImage} designId={sectionDesigns.about.id} editorEnabled={sectionEditing('about')} privatePreview={privatePreview} primary={primary} labels={uiCopy} aiAvailable={aiSuggestionsAvailable} onChange={(patch) => updateSection('about', patch)} onSuggest={(field, value) => requestFieldSuggestion(field, value)} onSuggestVariant={(field, value, direction) => requestFieldSuggestion(field, value, direction)} /></div></section>}
      {(sections.services.enabled && (services.length > 0 || sections.services.intro || privatePreview)) && <section id="services" className="bg-white px-5 py-16 sm:py-20"><div className="mx-auto max-w-6xl"><p className="text-xs font-bold uppercase tracking-[0.25em]" style={{ color: primary }}>{sections.services.eyebrow || (foodBusiness ? 'Menu' : 'What we do')}</p>{editable('services.title', sections.services.title || (foodBusiness ? 'Menu' : 'Services'), (value) => updateSection('services', { title: value }), 'mt-3 text-3xl font-black text-slate-900', 'h2')}{(sections.services.intro || privatePreview) && editable('services.intro', sections.services.intro || 'Add a short introduction to your services', (value) => updateSection('services', { intro: value }), 'mt-4 max-w-3xl whitespace-pre-line text-base leading-7 text-slate-600', 'p', true)}{(sections.services.highlights || []).length > 0 && <ul className="mt-5 flex flex-wrap gap-2">{sections.services.highlights!.map((item, index) => <li key={`${item}-${index}`} className="rounded-full bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-700">{item}</li>)}</ul>}{services.length > 0 && <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{services.map((item, index) => { const service = typeof item === 'string' ? { name: item, description: '' } : item; return <article key={`${service.name}-${index}`} className="rounded-2xl border border-slate-200 bg-slate-50 p-5"><h3 className="text-lg font-black text-slate-900">{service.name}</h3>{service.description && <p className="mt-2 text-sm leading-6 text-slate-600">{service.description}</p>}</article>; })}</div>}</div></section>}
      {(whyChoose.enabled && (whyChoose.text || (whyChoose.highlights || []).length) || privatePreview) && <section id="why-choose" className="px-5 py-14 sm:py-16"><div className="mx-auto max-w-4xl text-center">{editable('why_choose.title', whyChoose.title || 'Why choose us', (value) => updateSection('why_choose', { enabled: true, title: value }), 'text-3xl font-black text-slate-900', 'h2')}{editable('why_choose.text', whyChoose.text || 'Add a short reason customers should choose this business', (value) => updateSection('why_choose', { enabled: true, text: value }), 'mx-auto mt-4 max-w-2xl text-base leading-7 text-slate-600', 'p', true)}{(whyChoose.highlights || []).length > 0 && <div className="mt-7 grid gap-3 text-left sm:grid-cols-2">{whyChoose.highlights!.map((highlight, index) => <article key={`${highlight.title}-${index}`} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h3 className="font-bold text-slate-900">{highlight.title}</h3>{highlight.description && <p className="mt-1 text-sm leading-6 text-slate-600">{highlight.description}</p>}</article>)}</div>}</div></section>}

      {((gallery.enabled && gallery.items.some(Boolean)) || privatePreview) && <section id="gallery" className="bg-slate-50 px-5 py-16 sm:py-20"><div className="mx-auto max-w-3xl text-center">{editable('gallery.title', gallery.title || 'Gallery', (value) => updateSection('gallery', { title: value }), 'text-3xl font-black tracking-tight text-slate-900', 'h2')}</div>{gallery.items.filter(Boolean).length > 0 && <div className="mx-auto mt-12 grid max-w-6xl gap-5 sm:grid-cols-2 lg:grid-cols-3">{gallery.items.filter(Boolean).map((image, index) => <img key={`${image}-${index}`} src={image} alt={`${draft.business_name} gallery item ${index + 1}`} className="aspect-[4/3] w-full rounded-2xl object-cover shadow-sm" />)}</div>}{sectionEditing('gallery') && <div className="mx-auto mt-8 max-w-2xl space-y-2">{gallery.items.map((image, index) => <div key={`gallery-edit-${index}`} className="flex gap-2"><input value={image} onChange={(event) => updateGalleryImage(index, event.target.value)} placeholder={uiCopy.imageUrl} className="min-w-0 flex-1 rounded border border-slate-300 px-3 py-2 text-sm" /><button type="button" onClick={() => removeGalleryImage(index)} className="rounded border border-slate-300 px-3 text-xs font-bold">{uiCopy.remove}</button></div>)}<button type="button" onClick={addGalleryImage} className="rounded border border-slate-300 px-3 py-2 text-xs font-bold">{uiCopy.addImage}</button></div>}</section>}

      {(openingHours.enabled && publicHours.length > 0 || privatePreview) && <section id="opening-hours" className="px-5 py-14 sm:py-16"><div className="mx-auto max-w-3xl rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200">{editable('opening_hours.title', openingHours.title || 'Opening Hours', (value) => updateSection('opening_hours', { title: value }), 'text-2xl font-black text-slate-900', 'h2')}{publicHours.length > 0 && <dl className="mt-6 divide-y divide-slate-100">{publicHours.map((item, index) => <div key={`${item.day}-${index}`} className="flex justify-between gap-6 py-3 text-sm"><dt className="font-semibold text-slate-700">{item.day}</dt><dd className="text-right text-slate-600">{item.hours}</dd></div>)}</dl>}{sectionEditing('opening_hours') && <div className="mt-6 space-y-2">{openingHours.items.map((item, index) => <div key={`hours-edit-${index}`} className="grid grid-cols-[1fr_1.4fr_auto] gap-2"><input value={item.day} onChange={(event) => updateOpeningHour(index, 'day', event.target.value)} placeholder={uiCopy.day} className="rounded border border-slate-300 px-2 py-2 text-sm" /><input value={item.hours} onChange={(event) => updateOpeningHour(index, 'hours', event.target.value)} placeholder={uiCopy.hoursOrClosed} className="rounded border border-slate-300 px-2 py-2 text-sm" /><button type="button" onClick={() => removeOpeningHour(index)} className="rounded border border-slate-300 px-2 text-xs font-bold">{uiCopy.remove}</button></div>)}<button type="button" onClick={addOpeningHour} className="rounded border border-slate-300 px-3 py-2 text-xs font-bold">{uiCopy.addHours}</button></div>}</div></section>}

      {(faq.enabled && publicFaqs.length > 0 || (privatePreview && faq.enabled)) && <section id="faq" className="px-5 py-14 sm:py-16"><div className="mx-auto max-w-3xl">{editable('faq.title', faq.title || 'Frequently Asked Questions', (value) => updateSection('faq', { title: value }), 'text-3xl font-black text-slate-900', 'h2')}<div className="mt-6 space-y-3">{publicFaqs.map((item, index) => <details key={`${item.question}-${index}`} className="rounded-xl border border-slate-200 bg-white p-5"><summary className="cursor-pointer font-bold text-slate-900">{item.question}</summary><p className="mt-3 text-sm leading-6 text-slate-600">{item.answer}</p></details>)}</div>{sectionEditing('faq') && <div className="mt-8 space-y-4">{faq.items.map((item, index) => <div key={`faq-edit-${index}`} className="rounded-xl border border-dashed border-slate-300 p-4">{editable(`faq.${index}.question`, item.question || '', (value) => updateFaq(index, 'question', value), 'font-bold text-slate-800', 'p', true)}{editable(`faq.${index}.answer`, item.answer || '', (value) => updateFaq(index, 'answer', value), 'mt-2 text-sm text-slate-600', 'p', true)}<button type="button" onClick={() => removeFaq(index)} className="mt-3 rounded border border-slate-300 px-3 py-2 text-xs font-bold">{uiCopy.removeFaq}</button></div>)}<button type="button" onClick={addFaq} className="rounded border border-slate-300 px-3 py-2 text-xs font-bold">{uiCopy.addFaq}</button></div>}</div></section>}


      {((!readOnly && (sections.contact.address || sections.contact.city || sections.contact.region || sections.contact.country)) || (readOnly && contactVisibility.address && (sections.contact.address || sections.contact.city || sections.contact.region || sections.contact.country)) || privatePreview) && <section id="location" className="px-5 py-14"><div className="mx-auto max-w-4xl rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200">{editable('contact.location_label', sections.contact.location_label || 'Location', (value) => updateSection('contact', { location_label: value }), 'text-xs font-bold uppercase tracking-[0.25em]', 'p')} {editable('contact.location_title', sections.contact.location_title || 'Find the business', (value) => updateSection('contact', { location_title: value }), 'mt-2 text-2xl font-black text-slate-900', 'h2')}{editable('contact.location_intro', sections.contact.location_intro || '', (value) => updateSection('contact', { location_intro: value }), 'mt-3 text-sm text-slate-600', 'p', true)}<div className="mt-5 space-y-1 text-slate-600">{(!readOnly || contactVisibility.address) && sections.contact.address && <p>{sections.contact.address}</p>}{(!readOnly || contactVisibility.address) && <p>{[sections.contact.city, sections.contact.region, sections.contact.country].filter(Boolean).join(', ')}</p>}</div></div></section>}

      <section id="contact" className="px-5 py-16 text-white sm:py-20" style={{ backgroundColor: dark }}><div className="mx-auto max-w-7xl"><div className="flex flex-col gap-8 border-b border-white/15 pb-10 md:flex-row md:items-start md:justify-between"><div className="max-w-xl"><div className="flex items-center gap-3">{content.logo && <img src={content.logo} alt="" className="h-12 w-12 rounded-lg object-contain" />}<h2 className="text-xl font-black">{draft.business_name}</h2></div>{editable('contact.eyebrow', contact.eyebrow || 'Contact', (value) => updateContact('eyebrow', value), 'mt-6 text-xs font-bold uppercase tracking-[0.25em] text-white/60', 'p')}{editable('contact.title', contact.title || 'Get in touch', (value) => updateContact('title', value), 'mt-2 text-3xl font-black', 'h2')}{editable('contact.message', contact.message || 'Add a short contact message', (value) => updateContact('message', value), 'mt-4 max-w-lg text-sm leading-7 text-white/75', 'p', true)}</div><div className="w-full max-w-md space-y-4 text-sm">{contactRow('phone', 'phone number', 'Add phone number')}{contactRow('whatsapp', 'WhatsApp number', 'Add WhatsApp number')}{contactRow('email', 'business email', 'Add business email')}{contactRow('website', 'website URL', 'Add website URL')}{addressRow}</div></div><div className="flex flex-col gap-3 pt-6 text-sm text-white/60 sm:flex-row sm:items-center sm:justify-between"><p>{draft.business_name}</p>{(!attributionEligible || attributionVisible) && <p>Generated Website by ListAcrossEU</p>}</div></div></section>
    {page === 'contact' && location.map_enabled && mapQuery && <section id="map" className="mx-auto max-w-7xl bg-white px-5 py-10"><div className="overflow-hidden rounded-2xl shadow-sm ring-1 ring-slate-200"><iframe title={`Map for ${draft.business_name}`} src={`https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed`} className="h-72 w-full border-0" loading="lazy" /></div>{location.directions_enabled && <a href={directionsUrl} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex rounded-lg bg-slate-900 px-4 py-2 text-sm font-bold text-white">Get directions</a>}</section>}
    {page === 'contact' && site.contact_form?.enabled !== false && <section id="contact-form" className="mx-auto max-w-4xl px-5 py-10"><h2 className="text-2xl font-black text-slate-900">Send a message</h2><GeneratedWebsiteContactForm slug={site.website_slug} previewToken={previewToken} /></section>}
    {socialLinkElements.length > 0 && <div className="flex flex-wrap gap-2 border-t border-white/10 px-5 py-4">{socialLinkElements}</div>}
    </main>

    {!readOnly && !editorPanelOpen && <button type="button" onClick={toggleEditorPanel} aria-label={uiCopy.editorExpand} className="fixed bottom-4 right-4 z-30 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-800 shadow-2xl"><ChevronUp size={16} />{uiCopy.websiteEditor}{dirty && <span className="h-2 w-2 rounded-full bg-amber-500" aria-label={uiCopy.unsavedChanges} />}</button>}

    {!readOnly && editorPanelOpen && <aside className="fixed bottom-4 right-4 z-30 max-h-[min(80vh,42rem)] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl" onClick={(event) => event.stopPropagation()}>
      <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">{uiCopy.website}</p><p className="mt-1 text-sm font-semibold">{dirty ? uiCopy.unsavedChanges : notice || uiCopy.saved}</p>{sharedError && <p role="alert" className="mt-1 text-xs font-semibold text-red-700">{sharedError}</p>}</div><div className="flex items-center gap-3"><button type="button" onClick={() => setEditorEnabled(!editorEnabled)} className="text-xs font-bold text-blue-700">{editorEnabled ? uiCopy.preview : uiCopy.edit}</button><button type="button" onClick={toggleEditorPanel} aria-label={uiCopy.website} className="rounded p-1 text-slate-500 hover:bg-slate-100"><ChevronDown size={18} /></button></div></div>
      <div className="mt-3 space-y-3 rounded-lg border border-slate-200 p-3"><div className="grid grid-cols-2 gap-2"><label className="text-xs font-semibold text-slate-700">{uiCopy.languageLimit}<select value={languageConfig.max_count} onChange={(event) => updateLanguageConfig({ max_count: Number(event.target.value) === 4 ? 4 : 1 })} className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-xs"><option value="1">{uiCopy.oneLanguage}</option><option value="4">{uiCopy.upToFourLanguages}</option></select></label><label className="text-xs font-semibold text-slate-700">{uiCopy.primaryLanguage}<select value={languageConfig.primary} onChange={(event) => updateLanguageConfig({ primary: event.target.value as SupportedLang, additional: languageConfig.additional.filter((code) => code !== event.target.value) })} className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-xs">{SUPPORTED_GENERATED_WEBSITE_LANGUAGES.map((code) => <option key={code} value={code}>{code.toUpperCase()}</option>)}</select></label></div>{languageConfig.max_count === 4 && <div><p className="text-xs font-semibold text-slate-700">{uiCopy.additionalLanguages}</p><div className="mt-2 grid grid-cols-3 gap-2">{SUPPORTED_GENERATED_WEBSITE_LANGUAGES.filter((code) => code !== languageConfig.primary).map((code) => <label key={code} className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={languageConfig.additional.includes(code)} disabled={!languageConfig.additional.includes(code) && languageConfig.additional.length >= 3} onChange={(event) => updateLanguageConfig({ additional: event.target.checked ? [...languageConfig.additional, code] : languageConfig.additional.filter((item) => item !== code) })} />{code.toUpperCase()}</label>)}</div></div>}</div>
      <div className="mt-3 grid grid-cols-2 gap-2">{!privatePreview && <button type="button" onClick={openStandalonePreview} className="rounded border border-slate-200 px-3 py-2 text-xs font-bold">{uiCopy.preview}</button>}<button type="button" onClick={() => setShowAppearance(!showAppearance)} className="rounded border border-slate-200 px-3 py-2 text-xs font-bold">{uiCopy.appearance}</button><button type="button" onClick={saveDraft} disabled={saving || Boolean(colorError)} className="col-span-2 rounded bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">{saving ? uiCopy.saving : dirty ? uiCopy.save : uiCopy.saved}</button>{privatePreview && <button type="button" onClick={requestPublish} disabled={saving} className="col-span-2 rounded bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">{uiCopy.payAndPublish}</button>}</div>{privatePreview && site.publication_state === 'payment_required' && !notice && <p className="mt-2 text-center text-xs text-amber-700">{uiCopy.paymentRequired}</p>}{privatePreview && notice && <p className="mt-2 text-center text-xs text-slate-600">{notice}</p>}
      {privatePreview && <section className="mt-3 space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3" aria-label="Generated pages"><p className="text-xs font-black uppercase tracking-wider text-blue-900">Website pages</p><p className="text-[11px] leading-4 text-slate-600">Your homepage is complete. Generate only the additional pages supported by your current business content.</p><button type="button" onClick={() => void generatePages()} disabled={saving} className="w-full rounded bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">{saving ? 'Generating pages…' : 'Generate Pages'}</button>{review.pages_started && <div className="mt-2 grid grid-cols-2 gap-2 border-t border-blue-200 pt-2">{pageLinks.filter((item) => item.id !== 'home' && item.available).map((item) => <a key={item.id} href={pageHref(item.id)} className="rounded border border-emerald-300 bg-white px-2 py-1.5 text-center text-[11px] font-bold text-emerald-800 hover:bg-emerald-50">{item.label}</a>)}</div>}</section>}
      <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2"><div><p className="text-xs font-bold text-slate-700">{uiCopy.footerAttribution}</p><p className="text-[11px] text-slate-500">{attributionEligible ? uiCopy.attributionChoice : uiCopy.hiddenAfterPaidMonth}</p></div><button type="button" onClick={toggleAttribution} disabled={!attributionEligible} aria-label={attributionVisible ? uiCopy.hideFooter : uiCopy.showFooter} className="rounded p-1 text-slate-700 disabled:cursor-not-allowed disabled:opacity-40">{attributionVisible ? <Eye size={18} /> : <EyeOff size={18} />}</button></div>
      {showAppearance && <div className="mt-4 space-y-3 border-t pt-3"><p className="text-xs text-slate-600">{uiCopy.chooseColor}</p><div className="grid grid-cols-4 gap-2">{PALETTES.map(([p, d]) => <button key={p} type="button" aria-label={`Use ${p} palette`} onClick={() => { updateTheme('primary', p); updateTheme('dark', d); }} className="h-8 rounded-full border-2 border-white ring-1 ring-slate-300" style={{ background: `linear-gradient(90deg, ${p} 50%, ${d} 50%)` }} />)}</div><div className="grid grid-cols-2 gap-2"><label className="text-xs font-semibold">{uiCopy.accent}<input type="color" value={primary} onChange={(event) => updateTheme('primary', event.target.value)} className="mt-1 h-10 w-full cursor-pointer rounded border p-1" /><input type="text" value={primaryInput} onChange={(event) => updateCustomColor('primary', event.target.value)} placeholder="#2563eb" className="mt-1 w-full rounded border px-2 py-1 text-xs font-normal" /></label><label className="text-xs font-semibold">{uiCopy.darkBackground}<input type="color" value={dark} onChange={(event) => updateTheme('dark', event.target.value)} className="mt-1 h-10 w-full cursor-pointer rounded border p-1" /><input type="text" value={darkInput} onChange={(event) => updateCustomColor('dark', event.target.value)} placeholder="#0f172a" className="mt-1 w-full rounded border px-2 py-1 text-xs font-normal" /></label></div><label className="block text-xs font-semibold">{uiCopy.heroBackgroundImageUrl}<input type="url" value={sections.hero.image} onChange={(event) => updateSection('hero', { image: event.target.value })} placeholder="https://example.com/image.jpg" className="mt-1 w-full rounded border px-2 py-1 text-xs font-normal" /></label><div className="grid grid-cols-2 gap-2"><label className="text-xs font-semibold">{uiCopy.imagePosition}<select value={heroImagePosition} onChange={(event) => updateSection('hero', { image_position: event.target.value })} className="mt-1 w-full rounded border px-2 py-1 text-xs font-normal"><option>center</option><option>top</option><option>bottom</option><option>left</option><option>right</option></select></label><label className="text-xs font-semibold">{uiCopy.overlayStrength}<input type="range" min="0.35" max="0.9" step="0.05" value={heroOverlay} onChange={(event) => updateSection('hero', { overlay: Number(event.target.value) })} className="mt-3 w-full" /></label></div>{colorError && <p className="text-xs font-semibold text-red-600">{colorError}</p>}<button type="button" onClick={resetSuggested} className="text-xs font-bold text-slate-600 underline">{uiCopy.resetColor}</button></div>}
      {!privatePreview && <div className="mt-3 space-y-2"><button type="button" onClick={() => setNotice(uiCopy.paymentUnavailable)} className="w-full rounded-lg px-3 py-2 text-sm font-bold text-white" style={{ backgroundColor: primary }}>{uiCopy.proceedPayment}</button><a href={`/${lang}/dashboard/generated-website?business=${businessId}`} className="block text-center text-xs font-bold text-slate-600">{uiCopy.backToDashboard}</a>{notice && <p className="text-center text-xs text-slate-600">{notice}</p>}</div>}
    </aside>}
  </div></GeneratedWebsiteAppearanceLayer>;
}
