'use client';

import { useEffect, useState } from 'react';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';
import InlineEditable from './InlineEditable';
import GeneratedWebsiteNavigation, { type GeneratedWebsiteNavigationLink } from './GeneratedWebsiteNavigation';
import GeneratedWebsiteAppearanceControls from './GeneratedWebsiteAppearanceControls';
import { GeneratedWebsiteAppearanceLayer, normalizeAppearance } from './GeneratedWebsiteAppearance';
import GeneratedWebsiteHeroSlider from './GeneratedWebsiteHeroSlider';
import GeneratedHeroSliderSettings from './GeneratedHeroSliderSettings';
import { getLocalizedGeneratedPage, getLocalizedWebsiteView, localizedContentFor, normalizeWebsiteLanguageConfig, SUPPORTED_GENERATED_WEBSITE_LANGUAGES, type GeneratedWebsite, type GeneratedWebsitePage, type SupportedLang } from './generated-page-schema';

function csrfToken() {
  if (typeof document === 'undefined') return '';
  return document.cookie.split('; ').find((cookie) => cookie.startsWith('csrftoken='))?.split('=').slice(1).join('=') || '';
}

export default function ServiceProTemplate({ initial, businessId, lang, readOnly = false, privatePreview = false, activePage = 'home' }: { initial: GeneratedWebsite; businessId: string; lang: string; readOnly?: boolean; privatePreview?: boolean; activePage?: GeneratedWebsitePage }) {
  const [draft, setDraft] = useState(initial);
  const [activeLanguage, setActiveLanguage] = useState<SupportedLang>(() => normalizeWebsiteLanguageConfig(initial.website.language_config, lang).primary);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [activeField, setActiveField] = useState<string | null>(null);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [editorEnabled, setEditorEnabled] = useState(!readOnly);

  const view = getLocalizedWebsiteView(draft.website, activeLanguage);
  const site = view.website;
  const config = view.config;
  const sections = site.sections;
  const contact = site.contact;
  const primary = site.theme.primary;
  const dark = site.theme.dark;
  const heroImage = sections.hero.image || site.content?.hero_image || '';
  const heroSlides = sections.hero.slides?.length ? sections.hero.slides : [{ enabled: true, title: sections.hero.title, tagline: sections.hero.tagline, cta_label: sections.hero.cta_label || 'Request a quote', cta_href: '#contact', order: 0 }];
  const services = sections.services.items.filter((item) => typeof item === 'string' ? item.trim() : Boolean(item.name?.trim() && !item.private_placeholder));
  const gallery = sections.gallery || { enabled: false, title: 'Projects', items: [] };
  const hours = sections.opening_hours || { enabled: false, title: 'Opening Hours', items: [] };
  const faq = sections.faq || { enabled: false, title: 'Frequently Asked Questions', items: [] };
  const appearance = normalizeAppearance(site.appearance);
  const why = sections.why_choose || { enabled: false, title: 'Why choose us', text: '' };
  const aboutFeatures = sections.about.features || [];
  const whyHighlights = why.highlights || [];
  const serviceHighlights = sections.services.highlights || [];
  const generatedPages = site.pages || {};
  const pageContent = getLocalizedGeneratedPage(site, activeLanguage, activePage);
  const pageHref = (nextPage: GeneratedWebsitePage) => privatePreview ? `/${lang}/premium-preview?business=${businessId}&page=${nextPage}` : `/${lang}/generated/${site.website_slug}${nextPage === 'home' ? '' : `/${nextPage}`}`;
  const generatedPageIds: Array<Exclude<GeneratedWebsitePage, 'home'>> = ['about', 'services', 'menu', 'gallery', 'projects', 'faq', 'contact'];
  const pages: Array<{ id: GeneratedWebsitePage; label: string }> = [{ id: 'home', label: 'Home' }, ...generatedPageIds.filter((id) => generatedPages[id]?.enabled).map((id) => ({ id, label: generatedPages[id]?.title || id }))];
  const navigationLinks: GeneratedWebsiteNavigationLink[] = pages.map((item) => ({ ...item, label: item.id === 'home' ? item.label : String(getLocalizedGeneratedPage(site, activeLanguage, item.id).title || item.label), href: pageHref(item.id), available: true }));
  const languageControl = config.additional.length > 0 ? <label className="text-xs font-bold"><span className="sr-only">Language</span><select value={activeLanguage} onChange={(event) => setActiveLanguage(event.target.value as SupportedLang)} className="rounded border border-current/30 bg-transparent px-2 py-1 text-xs"><option value={config.primary}>{config.primary.toUpperCase()}</option>{config.additional.map((code) => <option key={code} value={code}>{code.toUpperCase()}</option>)}</select></label> : undefined;
  const contactHref = generatedPages.contact?.enabled ? pageHref('contact') : pageHref('home') + '#contact';

  useEffect(() => {
    if (readOnly) return;
    fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/ai-capabilities/`, { credentials: 'include' }).then((response) => response.ok ? response.json() : null).then((data) => setAiAvailable(Boolean(data?.suggestions))).catch(() => setAiAvailable(false));
  }, [readOnly]);

  function updateSection(section: keyof typeof sections, patch: Record<string, unknown>) {
    setDraft((current) => {
      const currentConfig = normalizeWebsiteLanguageConfig(current.website.language_config, lang);
      const shared = new Set(['enabled']);
      if (section === 'hero' || section === 'about') ['image', 'image_position', 'overlay'].forEach((field) => shared.add(field));
      if (section === 'gallery' || section === 'opening_hours') shared.add('items');
      if (section === 'contact') ['address', 'city', 'region', 'country'].forEach((field) => shared.add(field));
      const sharedPatch = Object.fromEntries(Object.entries(patch).filter(([key]) => shared.has(key)));
      const localizedPatch = Object.fromEntries(Object.entries(patch).filter(([key]) => !shared.has(key)));
      const localized = localizedContentFor(current.website);
      const languageContent = { ...(localized[activeLanguage] || {}) } as Record<string, any>;
      const languageSections = { ...(languageContent.sections || {}) };
      if (Object.keys(localizedPatch).length) languageSections[section] = { ...(languageSections[section] || {}), ...localizedPatch };
      const website = { ...current.website, language_config: currentConfig, localized: { ...localized, [activeLanguage]: { ...languageContent, sections: languageSections } } };
      if (Object.keys(sharedPatch).length) website.sections = { ...current.website.sections, [section]: { ...(current.website.sections[section] || {}), ...sharedPatch } };
      if (activeLanguage === currentConfig.primary) website.sections = { ...website.sections, [section]: { ...(website.sections[section] || {}), ...localizedPatch } };
      return { ...current, website };
    });
    setDirty(true); setNotice('');
  }

  function updateContact(field: 'eyebrow' | 'title' | 'message', value: string) {
    const localized = localizedContentFor(draft.website);
    const current = { ...(localized[activeLanguage] || {}) } as Record<string, any>;
    setDraft((valueDraft) => ({ ...valueDraft, website: { ...valueDraft.website, localized: { ...localized, [activeLanguage]: { ...current, contact: { ...(current.contact || {}), [field]: value } } } } }));
    setDirty(true); setNotice('');
  }

  function updateAppearance(next: typeof appearance) {
    setDraft((current) => ({ ...current, website: { ...current.website, appearance: next } }));
    setDirty(true); setNotice('');
  }

  async function suggest(field: string, value: string) {
    const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${businessId}/website/ai-suggest/`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken() }, body: JSON.stringify({ field, current_value: value, language: activeLanguage }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || 'Unable to generate a suggestion.');
    return String(data.suggestion || '');
  }

  const editable = (field: string, value: string, onChange: (value: string) => void, className: string, as: 'p' | 'h1' | 'h2' | 'h3' = 'p') => editorEnabled ? <InlineEditable as={as} value={value} fieldId={field} activeField={activeField} onSelect={setActiveField} onChange={onChange} className={className} multiline={as === 'p'} onSuggest={aiAvailable ? () => suggest(field, value) : undefined} /> : <span className={className}>{value}</span>;
  async function save() {
    setSaving(true); setNotice('');
    const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${businessId}/website/`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken() }, body: JSON.stringify({ template_id: draft.template_id, theme: site.theme, effects: site.effects, settings: site.settings, appearance: draft.website.appearance, contact: site.contact, language_config: site.language_config, localized: site.localized, sections: draft.website.sections }) });
    setSaving(false);
    if (response.ok) { setDirty(false); setNotice('Website draft saved.'); } else setNotice('Unable to save this draft.');
  }

  return <GeneratedWebsiteAppearanceLayer website={draft} page={activePage}><div className="min-h-screen overflow-x-clip bg-slate-100 text-slate-900" data-business-renderer={process.env.NODE_ENV !== 'production' ? 'premium-generated' : undefined} data-generated-page={activePage} onClick={() => setActiveField(null)}>
    <GeneratedWebsiteNavigation businessName={draft.business_name} logo={site.content?.logo} links={navigationLinks} activePage={activePage} homeHref={pageHref('home')} contactHref={contactHref} contactLabel="Contact" primary={primary} homepage={activePage === 'home'} previewMode={privatePreview} languageControl={languageControl} />
    <main id="top">
      {activePage !== 'home' && pageContent.enabled && <section id="page-intro" className="mx-auto max-w-4xl px-5 py-12 text-center"><h1 className="text-4xl font-black">{pageContent.title}</h1>{pageContent.intro && <p className="mt-4 whitespace-pre-line text-lg leading-8 text-slate-600">{pageContent.intro}</p>}</section>}
      {sections.hero.mode === 'slider' && <GeneratedWebsiteHeroSlider mode="slider" slides={heroSlides} primary={primary} fallbackTitle={sections.hero.title} fallbackTagline={sections.hero.tagline} ctaHref="#contact" className="bg-slate-950" />}
      <section className={'relative overflow-hidden bg-slate-950 px-5 pb-20 text-white sm:pb-28 ' + (activePage === 'home' ? 'pt-28 sm:pt-32' : 'pt-20 sm:pt-28')}><div className="absolute inset-0 opacity-30" style={{ backgroundImage: heroImage ? `url(${heroImage})` : undefined, backgroundPosition: 'center', backgroundSize: 'cover' }} /><div className="relative mx-auto grid max-w-7xl gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center"><div><p className="mb-5 text-sm font-black uppercase tracking-[0.22em]" style={{ color: primary }}>{site.content?.category || 'Professional local service'}</p>{editable('hero.title', sections.hero.title, (value) => updateSection('hero', { title: value }), 'max-w-3xl text-4xl font-black tracking-tight sm:text-6xl', 'h1')}{editable('hero.tagline', sections.hero.tagline, (value) => updateSection('hero', { tagline: value }), 'mt-6 max-w-2xl whitespace-pre-line text-lg leading-8 text-slate-300', 'p')}<div className="mt-8 flex flex-wrap gap-3"><a href="#contact" className="inline-flex rounded-lg px-5 py-3 font-black text-white" style={{ backgroundColor: primary }}>{sections.hero.cta_label || 'Request a quote'}</a>{sections.hero.secondary_cta_label && <a href="#about" className="inline-flex rounded-lg border border-white/50 px-5 py-3 font-black text-white">{sections.hero.secondary_cta_label}</a>}</div></div><div className="hidden rounded-2xl border border-white/15 bg-white/10 p-6 backdrop-blur sm:block"><p className="text-sm font-bold text-white/70">Ready to help</p><p className="mt-3 text-2xl font-black">{site.target_location || site.target_city || 'Your local area'}</p><p className="mt-2 text-sm leading-6 text-white/70">Clear service information, practical solutions and a direct way to get in touch.</p></div></div></section>
      <section id="about" className="mx-auto grid max-w-7xl gap-10 px-5 py-16 lg:grid-cols-[0.8fr_1.2fr] lg:items-center"><div className="min-h-56 rounded-2xl bg-slate-200" style={{ backgroundImage: sections.about.image ? `url(${sections.about.image})` : undefined, backgroundPosition: 'center', backgroundSize: 'cover' }} /><div><p className="text-sm font-black uppercase tracking-[0.2em]" style={{ color: primary }}>{sections.about.eyebrow || 'About the business'}</p>{editable('about.title', sections.about.title, (value) => updateSection('about', { title: value }), 'mt-3 text-3xl font-black', 'h2')}{sections.about.intro && editable('about.intro', sections.about.intro, (value) => updateSection('about', { intro: value }), 'mt-4 whitespace-pre-line text-lg leading-8 text-slate-700', 'p')}{editable('about.text', sections.about.text, (value) => updateSection('about', { text: value }), 'mt-5 whitespace-pre-line text-lg leading-8 text-slate-600', 'p')}{aboutFeatures.length > 0 && <div className="mt-6 grid gap-3 sm:grid-cols-2">{aboutFeatures.map((feature, index) => <div key={`${feature.title}-${index}`} className="rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="font-bold">{feature.title}</p>{feature.description && <p className="mt-1 text-sm leading-6 text-slate-600">{feature.description}</p>}</div>)}</div>}</div></section>
      {sections.services.enabled && <section id="services" className="bg-white px-5 py-16"><div className="mx-auto max-w-7xl"><p className="text-sm font-black uppercase tracking-[0.2em]" style={{ color: primary }}>{sections.services.eyebrow || 'What we do'}</p>{editable('services.title', sections.services.title || 'Services', (value) => updateSection('services', { title: value }), 'mt-2 text-3xl font-black', 'h2')}{sections.services.intro && editable('services.intro', sections.services.intro, (value) => updateSection('services', { intro: value }), 'mt-4 max-w-3xl whitespace-pre-line text-base leading-7 text-slate-600', 'p')}{serviceHighlights.length > 0 && <ul className="mt-5 flex flex-wrap gap-2">{serviceHighlights.map((item, index) => <li key={`${item}-${index}`} className="rounded-full bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-700">{item}</li>)}</ul>}<div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">{services.map((item, index) => { const service = typeof item === 'string' ? { name: item, description: '' } : item; return <article key={`${service.name}-${index}`} className="rounded-xl border border-slate-200 border-l-4 bg-slate-50 p-6 shadow-sm" style={{ borderLeftColor: primary }}>{editable(`services.${index}.name`, service.name || 'Service', (value) => { const next = sections.services.items.map((entry, entryIndex) => entryIndex === index ? { ...(typeof entry === 'string' ? {} : entry), name: value } : entry); updateSection('services', { items: next }); }, 'text-xl font-black', 'h3')}{editable(`services.${index}.description`, service.description || '', (value) => { const next = sections.services.items.map((entry, entryIndex) => entryIndex === index ? { ...(typeof entry === 'string' ? { name: entry } : entry), description: value } : entry); updateSection('services', { items: next }); }, 'mt-3 text-sm leading-6 text-slate-600', 'p')}</article>; })}</div></div></section>}
      <section className="px-5 py-10 text-white" style={{ backgroundColor: primary }}><div className="mx-auto flex max-w-7xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><h2 className="text-2xl font-black">Need a dependable local service?</h2><a href="#contact" className="w-fit rounded-lg bg-white px-5 py-3 font-black text-slate-900">Get in touch</a></div></section>
      {why.enabled && <section className="mx-auto max-w-4xl px-5 py-16 text-center">{editable('why_choose.title', why.title || 'Why choose us', (value) => updateSection('why_choose', { title: value }), 'text-3xl font-black', 'h2')}{editable('why_choose.text', why.text || '', (value) => updateSection('why_choose', { text: value }), 'mt-4 whitespace-pre-line text-lg leading-8 text-slate-600', 'p')}{whyHighlights.length > 0 && <div className="mt-7 grid gap-3 text-left sm:grid-cols-2">{whyHighlights.map((highlight, index) => <div key={`${highlight.title}-${index}`} className="rounded-xl bg-slate-100 p-4"><p className="font-bold">{highlight.title}</p>{highlight.description && <p className="mt-1 text-sm leading-6 text-slate-600">{highlight.description}</p>}</div>)}</div>}</section>}
      {gallery.enabled && gallery.items.length > 0 && <section id={activePage === 'gallery' ? 'gallery' : 'projects'} className="bg-slate-900 px-5 py-16 text-white"><div className="mx-auto max-w-7xl">{editable('gallery.title', gallery.title || 'Projects', (value) => updateSection('gallery', { title: value }), 'text-3xl font-black', 'h2')}<div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{gallery.items.filter(Boolean).map((image, index) => <img key={`${image}-${index}`} src={image} alt={`${draft.business_name} project ${index + 1}`} className="aspect-[4/3] w-full rounded-xl object-cover" />)}</div></div></section>}
      {hours.enabled && hours.items.length > 0 && <section className="mx-auto max-w-3xl px-5 py-16">{editable('opening_hours.title', hours.title || 'Opening Hours', (value) => updateSection('opening_hours', { title: value }), 'text-3xl font-black', 'h2')}<div className="mt-6 divide-y divide-slate-200 rounded-xl bg-white px-5">{hours.items.filter((item) => item.day && item.hours).map((item, index) => <div key={`${item.day}-${index}`} className="flex justify-between gap-5 py-4"><span className="font-bold">{item.day}</span><span className="text-slate-600">{item.hours}</span></div>)}</div></section>}
      {faq.enabled && faq.items.length > 0 && <section className="bg-white px-5 py-16"><div className="mx-auto max-w-3xl">{editable('faq.title', faq.title || 'Frequently Asked Questions', (value) => updateSection('faq', { title: value }), 'text-3xl font-black', 'h2')}<div className="mt-6 space-y-3">{faq.items.filter((item) => item.question && item.answer).map((item, index) => <details key={`${item.question}-${index}`} className="rounded-xl border border-slate-200 p-5"><summary className="cursor-pointer font-bold">{item.question}</summary><p className="mt-3 text-slate-600">{item.answer}</p></details>)}</div></div></section>}
      <section id="contact" className="bg-slate-950 px-5 py-16 text-white"><div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-2"><div><p className="text-sm font-black uppercase tracking-[0.2em]" style={{ color: primary }}>{contact.eyebrow || 'Contact'}</p>{editable('contact.title', contact.title || 'Let us help', updateContact.bind(null, 'title'), 'mt-3 text-4xl font-black', 'h2')}{editable('contact.message', contact.message || 'Tell us what you need.', updateContact.bind(null, 'message'), 'mt-4 whitespace-pre-line text-lg leading-8 text-slate-300', 'p')}{sections.contact.location_intro && <p className="mt-4 text-sm leading-7 text-slate-400">{sections.contact.location_intro}</p>}</div><div className="rounded-xl border border-white/10 bg-white/5 p-6 text-slate-200"><p>{[sections.contact.address, sections.contact.city, sections.contact.region, sections.contact.country].filter(Boolean).join(', ') || (privatePreview ? 'Add business location' : '')}</p>{contact.phone && <p className="mt-3">{contact.phone}</p>}{contact.whatsapp && <p className="mt-3">WhatsApp: {contact.whatsapp}</p>}{contact.email && <p className="mt-3">{contact.email}</p>}{contact.website && <p className="mt-3 break-all">{contact.website}</p>}</div></div></section>
    </main>
    {!readOnly && <aside className="fixed bottom-4 right-4 z-30 max-h-[min(80vh,42rem)] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-2xl"><div className="flex items-center justify-end gap-3"><button type="button" onClick={() => setEditorEnabled(!editorEnabled)} className="text-xs font-bold text-blue-700">{editorEnabled ? 'Preview' : 'Edit'}</button></div>{editorEnabled && <div className="my-3 border-t border-slate-200 pt-3"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Appearance</p><GeneratedWebsiteAppearanceControls appearance={appearance} page={activePage} onChange={updateAppearance} /><div className="mt-3"><GeneratedHeroSliderSettings mode={sections.hero.mode} slides={heroSlides} onModeChange={(mode) => updateSection('hero', { mode })} onSlidesChange={(slides) => updateSection('hero', { slides })} /></div></div>}<button type="button" onClick={save} disabled={saving || !dirty} className="mt-3 w-full rounded bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">{saving ? 'Saving...' : dirty ? 'Save website changes' : 'Saved'}</button>{privatePreview && <button type="button" onClick={() => fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${businessId}/website/generate-pages/`, { method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': csrfToken() } }).then((response) => response.ok && response.json()).then((data) => data?.website && setDraft((current) => ({ ...current, website: { ...current.website, ...data.website } })))} className="mt-2 w-full rounded border border-slate-300 px-3 py-2 text-xs font-bold">Generate Pages</button>}{notice && <p className="mt-2 text-center text-xs text-slate-600">{notice}</p>}</aside>}
  </div></GeneratedWebsiteAppearanceLayer>;
}
