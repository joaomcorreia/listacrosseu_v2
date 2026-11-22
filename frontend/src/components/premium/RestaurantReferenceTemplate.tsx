'use client';

import { useState } from 'react';
import { getLocalizedGeneratedPage, getLocalizedWebsiteView, type GeneratedWebsite, type GeneratedWebsitePage } from './generated-page-schema';
import { GeneratedWebsiteStickyHeader } from './GeneratedWebsiteSharedBehaviors';
import GeneratedWebsiteHeroSlider from './GeneratedWebsiteHeroSlider';
import UserSuppliedLink from '@/components/UserSuppliedLink';
import InlineEditable from './InlineEditable';
import { useGeneratedWebsiteEditor } from './GeneratedWebsiteEditorController';
import GeneratedWebsiteAppearanceControls from './GeneratedWebsiteAppearanceControls';
import { normalizeAppearance } from './GeneratedWebsiteAppearance';
import RestaurantEditorialSharedEditor from './RestaurantEditorialSharedEditor';

type Props = {
  initial: GeneratedWebsite;
  lang: string;
  activePage?: GeneratedWebsitePage;
  businessId?: string;
  privatePreview?: boolean;
  readOnly?: boolean;
};

function normalizedServices(items: GeneratedWebsite['website']['sections']['services']['items']) {
  return items
    .map((item) => typeof item === 'string' ? { name: item, description: '' } : item)
    .filter((item) => item.name?.trim() && !item.private_placeholder);
}

/**
 * Local visual-template proof of concept. It intentionally consumes the same
 * normalized GeneratedWebsite data as the established renderers; it does not
 * persist a template choice or carry any Elementor markup/assets.
 */
export default function RestaurantReferenceTemplate({ initial, lang, activePage = 'home', businessId = String(initial.business_id), privatePreview = false, readOnly = false }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const editor = useGeneratedWebsiteEditor();
  const working = editor.draft;
  const view = getLocalizedWebsiteView(working.website, lang);
  const site = view.website;
  const sections = site.sections;
  const content = site.content || { logo: '', hero_image: '', category: '', business_type: '', services: [], gallery: [], contact: site.contact, tagline: '', description: '' };
  const contact = { ...content.contact, ...site.contact };
  const gallery = (sections.gallery.items || []).filter(Boolean);
  const services = normalizedServices(sections.services.items || content.services || []);
  const heroImage = sections.hero.image || content.hero_image || gallery[0] || '';
  const aboutImage = sections.about.image || gallery[0] || '';
  const heading = sections.hero.title || initial.business_name;
  const tagline = sections.hero.tagline || content.tagline || sections.about.intro || '';
  const heroSlides = sections.hero.slides?.length ? sections.hero.slides : [{ enabled: true, title: heading, tagline, cta_label: sections.hero.cta_label || 'Explore the menu', cta_href: '#menu', order: 0 }];
  const aboutText = sections.about.intro || sections.about.text || content.description || '';
  const whyChoose = sections.why_choose || { enabled: false, title: '', text: '', highlights: [] };
  const openingHours = sections.opening_hours || { enabled: false, title: '', items: [] };
  const faqs = sections.faq || { enabled: false, title: '', items: [] };
  const primary = site.theme.primary || '#c66b37';
  const dark = site.theme.dark || '#153d3d';
  const location = [sections.contact.city, sections.contact.region, sections.contact.country].filter(Boolean).join(', ');
  const socialLinks = Object.entries(site.social_links || {}).filter(([, href]) => Boolean(href)) as Array<[string, string]>;
  const visible = contact.visibility || {};
  const contactItems = [
    visible.phone !== false && contact.phone ? { label: 'Phone', value: contact.phone, href: `tel:${contact.phone.replace(/\s/g, '')}` } : null,
    visible.whatsapp && contact.whatsapp ? { label: 'WhatsApp', value: contact.whatsapp, href: `https://wa.me/${contact.whatsapp.replace(/\D/g, '')}` } : null,
    visible.website !== false && contact.website ? { label: 'Website', value: contact.website.replace(/^https?:\/\//, ''), href: contact.website } : null,
    visible.email && contact.email ? { label: 'Email', value: contact.email, href: `mailto:${contact.email}` } : null,
  ].filter((item): item is { label: string; value: string; href: string } => Boolean(item));

  const editable = (fieldId: string, value: string, onChange: (value: string) => void, className = '', as: 'span' | 'p' | 'h1' | 'h2' | 'h3' = 'span', multiline = false) => privatePreview && !readOnly ? <InlineEditable as={as} value={value} fieldId={fieldId} activeField={null} onSelect={() => undefined} onChange={(value) => { onChange(value); editor.markDirty(); }} className={className} multiline={multiline} /> : <span className={className}>{value}</span>;
  if (activePage !== 'home') return <RestaurantEditorialInnerPage initial={working} lang={lang} page={activePage} businessId={businessId} privatePreview={privatePreview} />;

  return <div className="min-h-screen overflow-x-clip bg-[#fbf8f3] font-serif text-[#173e3d]" data-business-renderer={process.env.NODE_ENV !== 'production' ? 'restaurant-editorial-template' : undefined} data-generated-page={activePage} data-visual-template="restaurant-editorial">
    {privatePreview && !readOnly && <><RestaurantEditorialSharedEditor /><section className="mx-auto max-w-4xl border-b border-slate-200 bg-white p-4 font-sans"><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Website appearance</p><GeneratedWebsiteAppearanceControls appearance={normalizeAppearance(working.website.appearance)} page={activePage} onChange={editor.updateAppearance} onUpload={(target, file) => editor.uploadMedia(target, file)} /><div className="mt-3 flex gap-2"><button type="button" onClick={() => void editor.saveDraft()} disabled={editor.saving} className="rounded bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{editor.saving ? 'Saving…' : editor.dirty ? 'Save website changes' : 'Saved'}</button><button type="button" onClick={() => void editor.publish()} disabled={editor.saving} className="rounded bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Publish website</button></div>{(editor.error || editor.notice) && <p role={editor.error ? 'alert' : undefined} className={`mt-2 text-xs ${editor.error ? 'text-red-700' : 'text-emerald-700'}`}>{editor.error || editor.notice}</p>}</section></>}
    <GeneratedWebsiteStickyHeader className="border-b border-[#173e3d]/10 bg-[#fbf8f3]">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-5 py-5 sm:px-8 lg:px-12">
        <a href="#top" className="flex min-w-0 items-center gap-3 text-lg font-semibold tracking-tight" aria-label={`${initial.business_name} home`}>
          {content.logo && <img src={content.logo} alt="" className="h-9 w-9 shrink-0 object-contain" />}
          <span className="truncate">{initial.business_name}</span>
        </a>
        <nav aria-label="Website pages" className="hidden items-center gap-7 text-sm font-semibold lg:flex">
          <a href="#about" className="hover:opacity-60">About</a>
          {services.length > 0 && <a href="#menu" className="hover:opacity-60">Menu</a>}
          {gallery.length > 0 && <a href="#gallery" className="hover:opacity-60">Gallery</a>}
          {whyChoose.enabled && <a href="#why-choose" className="hover:opacity-60">Why us</a>}
          {faqs.enabled && <a href="#faq" className="hover:opacity-60">FAQ</a>}
          <a href="#contact" className="hover:opacity-60">Contact</a>
        </nav>
        <div className="hidden items-center gap-4 text-xs font-semibold lg:flex">
          {location && <span className="max-w-48 truncate">{location}</span>}
          <a href="#contact" className="rounded-full px-4 py-2 text-white" style={{ backgroundColor: primary }}>Contact</a>
        </div>
        <button type="button" onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen} className="rounded border border-[#173e3d]/20 px-3 py-2 text-xs font-bold lg:hidden">Menu</button>
      </div>
      {menuOpen && <nav aria-label="Mobile website pages" className="border-t border-[#173e3d]/10 px-5 pb-5 lg:hidden"><div className="flex flex-col gap-3 pt-4 text-sm font-semibold"><a href="#about" onClick={() => setMenuOpen(false)}>About</a>{services.length > 0 && <a href="#menu" onClick={() => setMenuOpen(false)}>Menu</a>}{gallery.length > 0 && <a href="#gallery" onClick={() => setMenuOpen(false)}>Gallery</a>}{whyChoose.enabled && <a href="#why-choose" onClick={() => setMenuOpen(false)}>Why us</a>}{faqs.enabled && <a href="#faq" onClick={() => setMenuOpen(false)}>FAQ</a>}<a href="#contact" onClick={() => setMenuOpen(false)}>Contact</a></div></nav>}
    </GeneratedWebsiteStickyHeader>

    <main id="top">
      {sections.hero.mode === 'slider' && <GeneratedWebsiteHeroSlider mode="slider" slides={heroSlides} primary={primary} fallbackTitle={heading} fallbackTagline={tagline} ctaHref="#menu" className="bg-[#173e3d]" />}
      {sections.hero.mode !== 'slider' && <section className="grid min-h-[min(46rem,calc(100vh-5rem))] lg:grid-cols-[42%_58%]">
        <div className="relative flex items-center overflow-hidden bg-[#fbf8f3] px-6 py-16 sm:px-12 lg:px-[clamp(3rem,7vw,9rem)]">
          <span className="absolute right-[-1.2rem] top-7 z-10 hidden h-9 w-9 rounded-full sm:block" style={{ backgroundColor: primary }} />
          <div className="relative z-10 max-w-md"><p className="text-xs font-bold uppercase tracking-[0.28em]" style={{ color: primary }}>{content.business_type || content.category || 'Restaurant'}</p>{editable('hero.title', heading, (value) => editor.updateSection('hero', { title: value }), 'mt-7 text-5xl leading-[0.94] tracking-tight sm:text-6xl xl:text-7xl', 'h1')}{tagline && editable('hero.tagline', tagline, (value) => editor.updateSection('hero', { tagline: value }), 'mt-7 max-w-sm whitespace-pre-line text-lg leading-8 text-[#173e3d]/75', 'p', true)}<div className="mt-9 flex flex-wrap gap-5"><a href="#menu" className="inline-flex items-center gap-3 border-b pb-2 text-sm font-bold" style={{ borderColor: primary, color: primary }}>{sections.hero.cta_label || 'Explore the menu'} <span aria-hidden="true">→</span></a><a href="#contact" className="inline-flex items-center gap-3 border-b border-[#173e3d]/30 pb-2 text-sm font-bold text-[#173e3d]">{sections.hero.secondary_cta_label || 'Contact us'}</a></div></div>
        </div>
        <div className="relative min-h-[22rem] overflow-hidden bg-[#173e3d] lg:min-h-0">
          {heroImage ? <img src={heroImage} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <div className="absolute inset-0" style={{ background: `linear-gradient(135deg, ${dark}, ${primary})` }} />}
          <div className="absolute inset-0 bg-[#102e2e]/25" />
          {location && <p className="absolute bottom-7 right-7 max-w-xs text-right text-sm italic text-white/90 sm:bottom-10 sm:right-10">Portuguese flavours in {location}.</p>}
        </div>
      </section>}

      {(sections.about.enabled || aboutText) && <section id="about" className="mx-auto grid max-w-[1320px] gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:px-12 lg:py-28">
        <div className="relative overflow-hidden bg-[#dfe3dc] shadow-[18px_18px_0_#e7d9c3]">{aboutImage ? <img src={aboutImage} alt="" className="aspect-[4/5] w-full object-cover" /> : <div className="aspect-[4/5]" style={{ background: `linear-gradient(145deg, ${dark}, ${primary})` }} />}</div>
        <div className="max-w-xl lg:pl-10"><p className="text-xs font-bold uppercase tracking-[0.28em]" style={{ color: primary }}>{sections.about.eyebrow || 'About'}</p>{editable('about.title', sections.about.title || `Welcome to ${working.business_name}`, (value) => editor.updateSection('about', { title: value }), 'mt-5 text-4xl leading-tight sm:text-5xl', 'h2')}{aboutText && editable('about.text', aboutText, (value) => editor.updateSection('about', { text: value }), 'mt-7 whitespace-pre-line text-lg leading-8 text-[#173e3d]/75', 'p', true)}{(sections.about.features || []).filter((feature) => feature.title || feature.description).map((feature, index) => <div key={`${feature.title}-${index}`} className="mt-5 border-l-2 pl-4" style={{ borderColor: primary }}><p className="font-bold">{feature.title}</p>{feature.description && <p className="mt-1 text-sm leading-6 text-[#173e3d]/70">{feature.description}</p>}</div>)}</div>
      </section>}

      {services.length > 0 && <section id="menu" className="bg-[#173e3d] px-5 py-20 text-[#fbf8f3] sm:px-8 lg:px-12 lg:py-28"><div className="mx-auto max-w-[1320px]"><div className="max-w-2xl"><p className="text-xs font-bold uppercase tracking-[0.28em] text-[#fbf8f3]/65">{sections.services.eyebrow || 'Our menu'}</p>{editable('services.title', sections.services.title || 'What we serve', (value) => editor.updateSection('services', { title: value }), 'mt-5 text-4xl leading-tight sm:text-5xl', 'h2')}{sections.services.intro && editable('services.intro', sections.services.intro, (value) => editor.updateSection('services', { intro: value }), 'mt-6 whitespace-pre-line text-lg leading-8 text-[#fbf8f3]/75', 'p', true)}</div><div className="mt-12 grid gap-x-14 gap-y-8 md:grid-cols-2">{services.map((service, index) => <article key={`${service.name}-${index}`} className="border-t border-[#fbf8f3]/25 pt-5"><div className="flex items-start justify-between gap-5">{editable(`services.${index}.name`, service.name || '', (value) => { const items = [...sections.services.items]; const current = typeof items[index] === 'string' ? { name: items[index] as string, description: '' } : { ...items[index] }; items[index] = { ...current, name: value }; editor.updateSection('services', { items }); }, 'text-2xl leading-tight', 'h3')}<span className="mt-2 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: primary }} /></div>{service.description && editable(`services.${index}.description`, service.description, (value) => { const items = [...sections.services.items]; const current = typeof items[index] === 'string' ? { name: items[index] as string, description: '' } : { ...items[index] }; items[index] = { ...current, description: value }; editor.updateSection('services', { items }); }, 'mt-3 max-w-xl whitespace-pre-line text-sm leading-7 text-[#fbf8f3]/70', 'p', true)}</article>)}</div></div></section>}

      {gallery.length > 0 && <section id="gallery" className="px-5 py-20 sm:px-8 lg:px-12 lg:py-28"><div className="mx-auto max-w-[1320px]"><div className="flex flex-wrap items-end justify-between gap-5"><div><p className="text-xs font-bold uppercase tracking-[0.28em]" style={{ color: primary }}>Gallery</p><h2 className="mt-5 text-4xl sm:text-5xl">{sections.gallery.title || 'A taste of the place'}</h2></div></div><div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{gallery.map((image, index) => <div key={`${image}-${index}`} className={index === 0 ? 'sm:col-span-2 sm:row-span-2' : ''}><img src={image} alt={`${initial.business_name} gallery image ${index + 1}`} className={'w-full rounded-sm object-cover shadow-sm ' + (index === 0 ? 'aspect-[4/3] sm:h-full sm:aspect-auto' : 'aspect-[4/3]')} /></div>)}</div></div></section>}

      {whyChoose.enabled && (whyChoose.text || (whyChoose.highlights || []).length > 0) && <section id="why-choose" className="border-y border-[#173e3d]/10 bg-[#f2eee6] px-5 py-20 sm:px-8 lg:px-12 lg:py-28"><div className="mx-auto grid max-w-[1320px] gap-12 lg:grid-cols-[0.82fr_1.18fr]"><div><p className="text-xs font-bold uppercase tracking-[0.28em]" style={{ color: primary }}>Why choose us</p><h2 className="mt-5 text-4xl leading-tight sm:text-5xl">{whyChoose.title || 'A reason to return'}</h2>{whyChoose.text && <p className="mt-6 whitespace-pre-line text-lg leading-8 text-[#173e3d]/75">{whyChoose.text}</p>}</div><div className="grid gap-4 sm:grid-cols-2">{(whyChoose.highlights || []).filter((item) => item.title || item.description).map((item, index) => <article key={`${item.title}-${index}`} className="border-t border-[#173e3d]/25 pt-5"><p className="text-xl">{item.title}</p>{item.description && <p className="mt-3 text-sm leading-7 text-[#173e3d]/70">{item.description}</p>}</article>)}</div></div></section>}

      {openingHours.enabled && openingHours.items.filter((item) => item.day || item.hours).length > 0 && <section id="opening-hours" className="px-5 py-20 sm:px-8 lg:px-12 lg:py-24"><div className="mx-auto grid max-w-[1080px] gap-10 border-y border-[#173e3d]/15 py-10 sm:grid-cols-[0.8fr_1.2fr] sm:py-14"><div><p className="text-xs font-bold uppercase tracking-[0.28em]" style={{ color: primary }}>Hours</p><h2 className="mt-5 text-4xl leading-tight">{openingHours.title || 'Opening hours'}</h2></div><dl className="divide-y divide-[#173e3d]/10">{openingHours.items.filter((item) => item.day || item.hours).map((item, index) => <div key={`${item.day}-${index}`} className="flex justify-between gap-5 py-4 text-base"><dt className="font-semibold">{item.day}</dt><dd className="text-right text-[#173e3d]/75">{item.hours}</dd></div>)}</dl></div></section>}

      {faqs.enabled && faqs.items.filter((item) => item.question || item.answer).length > 0 && <section id="faq" className="bg-[#173e3d] px-5 py-20 text-[#fbf8f3] sm:px-8 lg:px-12 lg:py-24"><div className="mx-auto grid max-w-[1080px] gap-10 lg:grid-cols-[0.75fr_1.25fr]"><div><p className="text-xs font-bold uppercase tracking-[0.28em] text-[#fbf8f3]/60">FAQ</p><h2 className="mt-5 text-4xl leading-tight">{faqs.title || 'Questions, answered'}</h2></div><div className="space-y-3">{faqs.items.filter((item) => item.question || item.answer).map((item, index) => <details key={`${item.question}-${index}`} className="border-b border-[#fbf8f3]/20 py-4"><summary className="cursor-pointer list-none pr-8 text-lg font-semibold marker:content-none">{item.question}<span className="float-right" style={{ color: primary }}>+</span></summary>{item.answer && <p className="mt-4 whitespace-pre-line text-sm leading-7 text-[#fbf8f3]/70">{item.answer}</p>}</details>)}</div></div></section>}

      <section id="cta" className="px-5 py-14 text-center text-white sm:px-8 lg:px-12" style={{ backgroundColor: primary }}><p className="text-xs font-bold uppercase tracking-[0.28em] text-white/70">Visit us</p><h2 className="mx-auto mt-4 max-w-2xl text-3xl leading-tight sm:text-4xl">Discover the flavours behind {initial.business_name}.</h2><a href="#contact" className="mt-7 inline-flex rounded-full border border-white/70 px-5 py-3 text-sm font-bold">{sections.hero.secondary_cta_label || 'Get in touch'}</a></section>

      <section id="contact" className="border-t border-[#173e3d]/10 bg-[#e9e3d7] px-5 py-20 sm:px-8 lg:px-12 lg:py-24"><div className="mx-auto grid max-w-[1320px] gap-12 lg:grid-cols-[0.95fr_1.05fr]"><div><p className="text-xs font-bold uppercase tracking-[0.28em]" style={{ color: primary }}>{contact.eyebrow || 'Contact'}</p><h2 className="mt-5 text-4xl leading-tight sm:text-5xl">{contact.title || 'Come and say hello'}</h2>{contact.message && <p className="mt-6 max-w-lg whitespace-pre-line text-lg leading-8 text-[#173e3d]/75">{contact.message}</p>}</div><div className="grid gap-7 sm:grid-cols-2"><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-[#173e3d]/60">Location</p><p className="mt-3 text-lg leading-7">{sections.contact.address && <>{sections.contact.address}<br /></>}{location || 'Location to be confirmed'}</p></div><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-[#173e3d]/60">Get in touch</p><div className="mt-3 space-y-2">{contactItems.length > 0 ? contactItems.map((item) => <UserSuppliedLink key={item.label} href={item.href} className="block break-words text-lg underline decoration-[#173e3d]/25 underline-offset-4 hover:decoration-current">{item.value}</UserSuppliedLink>) : <p className="text-lg text-[#173e3d]/70">Contact details to be confirmed</p>}</div></div></div></div>{site.contact_form?.enabled !== false && <form aria-label="Contact form preview" className="mx-auto mt-14 max-w-[1320px] border-t border-[#173e3d]/15 pt-10"><div className="grid gap-4 sm:grid-cols-2"><input disabled placeholder="Your name" className="border-b border-[#173e3d]/25 bg-transparent px-0 py-3 text-sm placeholder:text-[#173e3d]/55" /><input disabled placeholder="Your email" className="border-b border-[#173e3d]/25 bg-transparent px-0 py-3 text-sm placeholder:text-[#173e3d]/55" /></div><textarea disabled rows={4} placeholder="How can we help?" className="mt-4 w-full border-b border-[#173e3d]/25 bg-transparent px-0 py-3 text-sm placeholder:text-[#173e3d]/55" /><button type="button" disabled className="mt-5 rounded-full px-5 py-3 text-sm font-bold text-white opacity-75" style={{ backgroundColor: dark }}>Contact form preview</button></form>}</section>
    </main>

    <footer className="bg-[#fbf8f3] px-5 py-8 sm:px-8 lg:px-12"><div className="mx-auto flex max-w-[1320px] flex-col gap-4 text-sm text-[#173e3d]/70 sm:flex-row sm:items-center sm:justify-between"><p className="font-semibold text-[#173e3d]">{initial.business_name}</p><p>{location}</p><div className="flex flex-wrap items-center gap-3">{socialLinks.map(([network, href]) => <UserSuppliedLink key={network} href={href} className="rounded-full border border-[#173e3d]/20 px-3 py-1 text-xs font-bold capitalize hover:border-[#173e3d]/60">{network === 'x' ? 'X' : network}</UserSuppliedLink>)}{contact.website && <UserSuppliedLink href={contact.website} className="underline underline-offset-4">{contact.website.replace(/^https?:\/\//, '')}</UserSuppliedLink>}</div></div></footer>
  </div>;
}

function RestaurantEditorialInnerPage({ initial, lang, page, businessId, privatePreview }: { initial: GeneratedWebsite; lang: string; page: GeneratedWebsitePage; businessId: string; privatePreview: boolean }) {
  const view = getLocalizedWebsiteView(initial.website, lang);
  const site = view.website;
  const sections = site.sections;
  const content = site.content || { logo: '', hero_image: '', category: '', business_type: '', services: [], gallery: [], contact: site.contact, tagline: '', description: '' };
  const contact = { ...content.contact, ...site.contact };
  const primary = site.theme.primary || '#c66b37';
  const location = [sections.contact.city, sections.contact.region, sections.contact.country].filter(Boolean).join(', ');
  const pageContent = getLocalizedGeneratedPage(initial.website, lang, page);
  const title = pageContent.title || page.charAt(0).toUpperCase() + page.slice(1);
  const intro = pageContent.intro || '';
  const services = normalizedServices(sections.services.items || []);
  const gallery = (sections.gallery.items || []).filter(Boolean);
  const faqs = (sections.faq?.items || []).filter((item) => item.question?.trim() || item.answer?.trim());
  const hours = (sections.opening_hours?.items || []).filter((item) => item.day?.trim() || item.hours?.trim());
  const pageHref = (next: GeneratedWebsitePage) => privatePreview ? `/${lang}/premium-preview?business=${businessId}&page=${next}&template=restaurant-editorial` : `/${lang}/generated/${site.website_slug}${next === 'home' ? '' : `/${next}`}`;
  const pageLinks: Array<[GeneratedWebsitePage, string]> = [['home', 'Home'], ['about', 'About'], ['services', 'Menu'], ['gallery', 'Gallery'], ['faq', 'FAQ'], ['contact', 'Contact']];
  const address = [sections.contact.address, location].filter(Boolean).join(', ');
  const mapQuery = site.location?.address || address;
  const contactLinks = [
    contact.phone ? { label: contact.phone, href: `tel:${contact.phone.replace(/\s/g, '')}` } : null,
    contact.email ? { label: contact.email, href: `mailto:${contact.email}` } : null,
    contact.website ? { label: contact.website.replace(/^https?:\/\//, ''), href: contact.website } : null,
  ].filter((item): item is { label: string; href: string } => Boolean(item));

  return <div className="min-h-screen overflow-x-clip bg-[#fbf8f3] font-serif text-[#173e3d]" data-business-renderer={process.env.NODE_ENV !== 'production' ? 'restaurant-editorial-template' : undefined} data-generated-page={page} data-visual-template="restaurant-editorial">
    <header className="border-b border-[#173e3d]/10 bg-[#fbf8f3]"><div className="mx-auto flex max-w-[1320px] items-center justify-between gap-5 px-5 py-5 sm:px-8 lg:px-12"><a href={pageHref('home')} className="min-w-0 truncate text-lg font-semibold">{initial.business_name}</a><nav aria-label="Website pages" className="flex flex-wrap justify-end gap-x-5 gap-y-2 text-sm font-semibold">{pageLinks.map(([id, label]) => <a key={id} href={pageHref(id)} className={page === id ? 'underline decoration-2 underline-offset-8' : 'hover:opacity-60'}>{label}</a>)}</nav></div></header>
    <main>
      <section className="bg-[#173e3d] px-5 py-20 text-[#fbf8f3] sm:px-8 sm:py-28 lg:px-12"><div className="mx-auto max-w-[1080px]"><p className="text-xs font-bold uppercase tracking-[0.28em] text-[#fbf8f3]/65">{content.business_type || content.category || 'Restaurant'}</p><h1 className="mt-5 max-w-3xl text-5xl leading-tight sm:text-6xl">{title}</h1>{intro && <p className="mt-6 max-w-2xl whitespace-pre-line text-lg leading-8 text-[#fbf8f3]/75">{intro}</p>}<a href={pageHref('home') + '#contact'} className="mt-8 inline-flex rounded-full px-5 py-3 text-sm font-bold text-white" style={{ backgroundColor: primary }}>Contact us</a></div></section>
      {page === 'about' && <section className="mx-auto max-w-[1080px] px-5 py-16 sm:px-8 lg:px-12 lg:py-24"><div className="max-w-3xl">{(sections.about.intro || sections.about.text || content.description) && <p className="whitespace-pre-line text-lg leading-8 text-[#173e3d]/75">{sections.about.intro || sections.about.text || content.description}</p>}{(sections.about.features || []).filter((item) => item.title || item.description).map((item, index) => <article key={`${item.title}-${index}`} className="mt-8 border-l-2 pl-5" style={{ borderColor: primary }}><h2 className="text-2xl">{item.title}</h2>{item.description && <p className="mt-2 leading-7 text-[#173e3d]/70">{item.description}</p>}</article>)}</div></section>}
      {(page === 'services' || page === 'menu') && <section className="mx-auto max-w-[1080px] px-5 py-16 sm:px-8 lg:px-12 lg:py-24"><div className="grid gap-x-12 gap-y-8 md:grid-cols-2">{services.map((item, index) => <article key={`${item.name}-${index}`} className="border-t border-[#173e3d]/20 pt-5"><h2 className="text-2xl">{item.name}</h2>{item.description && <p className="mt-3 whitespace-pre-line leading-7 text-[#173e3d]/70">{item.description}</p>}</article>)}</div></section>}
      {(page === 'gallery' || page === 'projects') && <section className="mx-auto max-w-[1320px] px-5 py-16 sm:px-8 lg:px-12 lg:py-24"><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{gallery.map((image, index) => <img key={`${image}-${index}`} src={image} alt={`${initial.business_name} gallery image ${index + 1}`} className="aspect-[4/3] w-full rounded-sm object-cover" />)}</div>{page === 'projects' && gallery.length === 0 && <p className="text-lg text-[#173e3d]/70">{intro}</p>}</section>}
      {page === 'faq' && <section className="mx-auto max-w-[1080px] px-5 py-16 sm:px-8 lg:px-12 lg:py-24"><div className="space-y-3">{faqs.map((item, index) => <details key={`${item.question}-${index}`} className="border-b border-[#173e3d]/20 py-5"><summary className="cursor-pointer pr-8 text-lg font-semibold">{item.question}</summary>{item.answer && <p className="mt-3 whitespace-pre-line leading-7 text-[#173e3d]/70">{item.answer}</p>}</details>)}</div></section>}
      {page === 'contact' && <section className="mx-auto max-w-[1080px] px-5 py-16 sm:px-8 lg:px-12 lg:py-24"><div className="grid gap-12 lg:grid-cols-2"><div><p className="text-lg leading-8 text-[#173e3d]/75">{contact.message}</p><p className="mt-6 text-lg leading-8">{address || 'Location to be confirmed'}</p><div className="mt-6 space-y-2">{contactLinks.map((item) => <UserSuppliedLink key={item.href} href={item.href} className="block break-words text-lg underline underline-offset-4">{item.label}</UserSuppliedLink>)}</div></div>{hours.length > 0 && <dl className="divide-y divide-[#173e3d]/15">{hours.map((item, index) => <div key={`${item.day}-${index}`} className="flex justify-between gap-5 py-4"><dt className="font-semibold">{item.day}</dt><dd className="text-right text-[#173e3d]/70">{item.hours}</dd></div>)}</dl>}</div>{site.location?.map_enabled && mapQuery && <div className="mt-12 overflow-hidden rounded-sm shadow-sm"><iframe title={`Map for ${initial.business_name}`} src={`https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed`} className="h-80 w-full border-0" loading="lazy" /></div>}</section>}
    </main>
    <footer className="border-t border-[#173e3d]/10 px-5 py-8 sm:px-8 lg:px-12"><div className="mx-auto flex max-w-[1320px] flex-wrap justify-between gap-3 text-sm text-[#173e3d]/70"><span className="font-semibold text-[#173e3d]">{initial.business_name}</span><span>{location}</span></div></footer>
  </div>;
}
