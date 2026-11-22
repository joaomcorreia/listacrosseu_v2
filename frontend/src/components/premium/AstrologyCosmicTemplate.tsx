'use client';

import { useState } from 'react';
import { getLocalizedWebsiteView, type GeneratedWebsite, type GeneratedWebsitePage } from './generated-page-schema';
import { GeneratedWebsiteStickyHeader } from './GeneratedWebsiteSharedBehaviors';
import GeneratedWebsiteHeroSlider from './GeneratedWebsiteHeroSlider';
import UserSuppliedLink from '@/components/UserSuppliedLink';

type Props = { initial: GeneratedWebsite; lang: string; activePage?: GeneratedWebsitePage };

function servicesFrom(items: GeneratedWebsite['website']['sections']['services']['items']) {
  return items.map((item) => typeof item === 'string' ? { name: item, description: '' } : item)
    .filter((item) => item.name?.trim() && !item.private_placeholder).slice(0, 6);
}

/**
 * A CSS-built, Astrum-inspired visual composition. It deliberately consumes
 * the normal Generated Website object and uses no Elementor markup, runtime,
 * or reference-kit media.
 */
export default function AstrologyCosmicTemplate({ initial, lang, activePage = 'home' }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const view = getLocalizedWebsiteView(initial.website, lang);
  const site = view.website;
  const sections = site.sections;
  const content = site.content || { logo: '', hero_image: '', category: '', business_type: '', services: [], gallery: [], contact: site.contact, tagline: '', description: '' };
  const contact = { ...content.contact, ...site.contact };
  const services = servicesFrom(sections.services.items || content.services || []);
  const gallery = (sections.gallery.items || content.gallery || []).filter(Boolean);
  const heroImage = sections.hero.image || content.hero_image || gallery[0] || '';
  const aboutImage = sections.about.image || gallery[0] || '';
  const aboutText = sections.about.intro || sections.about.text || content.description || '';
  const heroSlides = sections.hero.slides?.length ? sections.hero.slides : [{ enabled: true, title: sections.hero.title || initial.business_name, tagline: sections.hero.tagline || content.tagline || '', cta_label: sections.hero.cta_label || 'Explore services', cta_href: '#services', order: 0 }];
  const why = sections.why_choose || { enabled: false, title: '', text: '', highlights: [] };
  const hours = sections.opening_hours || { enabled: false, title: '', items: [] };
  const faq = sections.faq || { enabled: false, title: '', items: [] };
  const location = [sections.contact.city, sections.contact.region, sections.contact.country].filter(Boolean).join(', ');
  const primary = site.theme.primary || '#d9b55b';
  const dark = site.theme.dark || '#160b35';
  const socialLinks = Object.entries(site.social_links || {}).filter(([, href]) => Boolean(href)) as Array<[string, string]>;
  const visible = contact.visibility || {};
  const contactItems = [
    visible.phone !== false && contact.phone ? { label: 'Phone', value: contact.phone, href: `tel:${contact.phone.replace(/\s/g, '')}` } : null,
    visible.whatsapp && contact.whatsapp ? { label: 'WhatsApp', value: contact.whatsapp, href: `https://wa.me/${contact.whatsapp.replace(/\D/g, '')}` } : null,
    visible.website !== false && contact.website ? { label: 'Website', value: contact.website.replace(/^https?:\/\//, ''), href: contact.website } : null,
    visible.email && contact.email ? { label: 'Email', value: contact.email, href: `mailto:${contact.email}` } : null,
  ].filter((item): item is { label: string; value: string; href: string } => Boolean(item));
  const pageLinks = [
    { href: '#about', label: 'About', enabled: Boolean(sections.about.enabled || aboutText) },
    { href: '#services', label: 'Services', enabled: services.length > 0 },
    { href: '#gallery', label: 'Gallery', enabled: gallery.length > 0 },
    { href: '#faq', label: 'FAQ', enabled: faq.enabled && faq.items.some((item) => item.question || item.answer) },
    { href: '#contact', label: 'Contact', enabled: true },
  ].filter((item) => item.enabled);

  return <div className="min-h-screen overflow-x-clip bg-[#12082d] font-serif text-[#f5edff]" data-business-renderer={process.env.NODE_ENV !== 'production' ? 'astrology-cosmic-template' : undefined} data-generated-page={activePage} data-visual-template="astrology-cosmic">
    <GeneratedWebsiteStickyHeader className="border-b border-white/10 bg-[#12082d]/92 backdrop-blur">
      <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-4 px-5 py-4 sm:px-8 lg:px-12">
        <a href="#top" className="flex min-w-0 items-center gap-3" aria-label={`${initial.business_name} home`}>
          {content.logo ? <img src={content.logo} alt="" className="h-10 w-10 shrink-0 rounded-full border border-white/30 object-contain" /> : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/30 text-lg" aria-hidden="true">✦</span>}
          <span className="truncate text-base font-semibold uppercase tracking-[0.14em] sm:text-lg">{initial.business_name}</span>
        </a>
        <nav aria-label="Website pages" className="hidden items-center gap-6 text-xs font-semibold uppercase tracking-[0.14em] lg:flex">{pageLinks.map((item) => <a key={item.href} href={item.href} className="text-white/75 transition hover:text-white">{item.label}</a>)}</nav>
        <a href="#contact" className="hidden rounded-full border px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] lg:inline-flex" style={{ borderColor: primary, color: primary }}>Book a reading</a>
        <button type="button" onClick={() => setMenuOpen((value) => !value)} aria-expanded={menuOpen} className="rounded border border-white/25 px-3 py-2 text-xs font-bold uppercase tracking-[0.1em] lg:hidden">Menu</button>
      </div>
      {menuOpen && <nav aria-label="Mobile website pages" className="border-t border-white/10 px-5 pb-5 lg:hidden"><div className="flex flex-col gap-3 pt-4 text-sm">{pageLinks.map((item) => <a key={item.href} href={item.href} onClick={() => setMenuOpen(false)}>{item.label}</a>)}</div></nav>}
    </GeneratedWebsiteStickyHeader>

    <main id="top">
      {sections.hero.mode === 'slider' && <GeneratedWebsiteHeroSlider mode="slider" slides={heroSlides} primary={primary} fallbackTitle={sections.hero.title || initial.business_name} fallbackTagline={sections.hero.tagline || content.tagline || ''} ctaHref="#services" className="bg-[#1b0d42]" />}
      <section className="relative isolate overflow-hidden px-5 py-24 sm:px-8 sm:py-32 lg:px-12 lg:py-40" style={{ background: `radial-gradient(circle at 50% 20%, ${primary}33, transparent 28%), radial-gradient(circle at 0% 90%, #4b2b82 0%, transparent 37%), linear-gradient(135deg, ${dark}, #12082d 58%, #251150)` }}>
        {heroImage && <img src={heroImage} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover opacity-25 mix-blend-screen" />}
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_15%_20%,rgba(255,255,255,.75)_0_1px,transparent_1.5px),radial-gradient(circle_at_85%_40%,rgba(255,255,255,.55)_0_1px,transparent_1.5px)] bg-[length:90px_90px,130px_130px] opacity-35" />
        <div className="mx-auto max-w-4xl text-center"><p className="text-xs font-bold uppercase tracking-[0.34em]" style={{ color: primary }}>{content.business_type || content.category || 'Spiritual guidance'}</p><h1 className="mx-auto mt-7 max-w-3xl text-5xl leading-[0.98] sm:text-6xl lg:text-7xl">{sections.hero.title || initial.business_name}</h1>{sections.hero.tagline && <p className="mx-auto mt-7 max-w-2xl whitespace-pre-line text-lg leading-8 text-white/75">{sections.hero.tagline}</p>}<div className="mt-10 flex flex-wrap justify-center gap-4"><a href="#services" className="rounded-full px-6 py-3 text-sm font-bold text-[#190d37]" style={{ backgroundColor: primary }}>{sections.hero.cta_label || 'Explore services'}</a><a href="#contact" className="rounded-full border border-white/45 px-6 py-3 text-sm font-bold text-white">{sections.hero.secondary_cta_label || 'Get in touch'}</a></div></div>
      </section>

      {(sections.about.enabled || aboutText) && <section id="about" className="relative overflow-hidden px-5 py-20 sm:px-8 lg:px-12 lg:py-28"><div className="mx-auto grid max-w-[1180px] gap-12 lg:grid-cols-[.88fr_1.12fr] lg:items-center"><div className="relative mx-auto w-full max-w-md"><div className="absolute -inset-5 rounded-full border border-white/15" /><div className="absolute -inset-11 rounded-full border border-white/10" />{aboutImage ? <img src={aboutImage} alt="" className="relative aspect-square w-full rounded-full border border-white/20 object-cover" /> : <div className="relative aspect-square rounded-full border border-white/20 bg-[radial-gradient(circle_at_50%_40%,rgba(217,181,91,.5),transparent_8%),radial-gradient(circle,transparent_0_44%,rgba(255,255,255,.26)_45%_45.5%,transparent_46%)]" />}</div><div><p className="text-xs font-bold uppercase tracking-[0.3em]" style={{ color: primary }}>{sections.about.eyebrow || 'About'}</p><h2 className="mt-5 text-4xl leading-tight sm:text-5xl">{sections.about.title || `Meet ${initial.business_name}`}</h2>{aboutText && <p className="mt-6 whitespace-pre-line text-lg leading-8 text-white/75">{aboutText}</p>}{(sections.about.features || []).filter((item) => item.title || item.description).slice(0, 3).map((item, index) => <div key={`${item.title}-${index}`} className="mt-5 border-l pl-4" style={{ borderColor: primary }}><p className="font-semibold">{item.title}</p>{item.description && <p className="mt-1 text-sm leading-6 text-white/60">{item.description}</p>}</div>)}</div></div></section>}

      {services.length > 0 && <section id="services" className="bg-[#1b0d42] px-5 py-20 sm:px-8 lg:px-12 lg:py-28"><div className="mx-auto max-w-[1180px]"><div className="mx-auto max-w-2xl text-center"><p className="text-xs font-bold uppercase tracking-[0.3em]" style={{ color: primary }}>{sections.services.eyebrow || 'Ways to connect'}</p><h2 className="mt-5 text-4xl sm:text-5xl">{sections.services.title || 'Our services'}</h2>{sections.services.intro && <p className="mt-6 whitespace-pre-line text-lg leading-8 text-white/70">{sections.services.intro}</p>}</div><div className="mt-12 grid gap-5 md:grid-cols-3">{services.map((service, index) => <article key={`${service.name}-${index}`} className="relative overflow-hidden border border-white/15 bg-white/[.055] p-7 text-center shadow-[0_20px_45px_rgba(0,0,0,.18)]"><span className="text-3xl" style={{ color: primary }}>✧</span><h3 className="mt-5 text-2xl">{service.name}</h3>{service.description && <p className="mt-4 text-sm leading-7 text-white/65">{service.description}</p>}<a href="#contact" className="mt-6 inline-flex border-b pb-1 text-xs font-bold uppercase tracking-[0.13em]" style={{ borderColor: primary, color: primary }}>Learn more</a></article>)}</div></div></section>}

      {gallery.length > 0 && <section id="gallery" className="px-5 py-20 sm:px-8 lg:px-12 lg:py-28"><div className="mx-auto max-w-[1180px]"><div className="text-center"><p className="text-xs font-bold uppercase tracking-[0.3em]" style={{ color: primary }}>Gallery</p><h2 className="mt-5 text-4xl sm:text-5xl">{sections.gallery.title || 'A glimpse inside'}</h2></div><div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{gallery.slice(0, 4).map((image, index) => <div key={`${image}-${index}`} className={index === 0 ? 'sm:col-span-2 sm:row-span-2' : ''}><img src={image} alt={`${initial.business_name} gallery image ${index + 1}`} className={`w-full border border-white/15 object-cover ${index === 0 ? 'aspect-[4/3] sm:h-full sm:aspect-auto' : 'aspect-[4/3]'}`} /></div>)}</div></div></section>}

      {why.enabled && (why.text || why.highlights?.length) && <section className="border-y border-white/10 bg-[#170a38] px-5 py-20 sm:px-8 lg:px-12 lg:py-28"><div className="mx-auto grid max-w-[1180px] gap-10 lg:grid-cols-[.85fr_1.15fr]"><div><p className="text-xs font-bold uppercase tracking-[0.3em]" style={{ color: primary }}>Why choose us</p><h2 className="mt-5 text-4xl leading-tight sm:text-5xl">{why.title || 'A grounded perspective'}</h2>{why.text && <p className="mt-6 whitespace-pre-line text-lg leading-8 text-white/70">{why.text}</p>}</div><div className="grid gap-4 sm:grid-cols-3">{(why.highlights || []).filter((item) => item.title || item.description).map((item, index) => <article key={`${item.title}-${index}`} className="border border-white/15 p-5"><span style={{ color: primary }}>✦</span><p className="mt-4 text-lg font-semibold">{item.title}</p>{item.description && <p className="mt-2 text-sm leading-6 text-white/60">{item.description}</p>}</article>)}</div></div></section>}

      {hours.enabled && hours.items.some((item) => item.day || item.hours) && <section className="px-5 py-20 sm:px-8 lg:px-12 lg:py-24"><div className="mx-auto grid max-w-[980px] gap-10 lg:grid-cols-[.85fr_1.15fr]"><div><p className="text-xs font-bold uppercase tracking-[0.3em]" style={{ color: primary }}>Availability</p><h2 className="mt-5 text-4xl">{hours.title || 'Opening hours'}</h2></div><dl className="divide-y divide-white/15 border-y border-white/15">{hours.items.filter((item) => item.day || item.hours).map((item, index) => <div key={`${item.day}-${index}`} className="flex justify-between gap-5 py-4"><dt className="font-semibold">{item.day}</dt><dd className="text-right text-white/65">{item.hours}</dd></div>)}</dl></div></section>}

      {faq.enabled && faq.items.some((item) => item.question || item.answer) && <section id="faq" className="bg-[#1b0d42] px-5 py-20 sm:px-8 lg:px-12 lg:py-24"><div className="mx-auto grid max-w-[1040px] gap-10 lg:grid-cols-[.72fr_1.28fr]"><div><p className="text-xs font-bold uppercase tracking-[0.3em]" style={{ color: primary }}>FAQ</p><h2 className="mt-5 text-4xl leading-tight">{faq.title || 'Questions and answers'}</h2></div><div>{faq.items.filter((item) => item.question || item.answer).map((item, index) => <details key={`${item.question}-${index}`} className="border-b border-white/15 py-5"><summary className="cursor-pointer list-none pr-8 text-lg font-semibold">{item.question}<span className="float-right" style={{ color: primary }}>+</span></summary>{item.answer && <p className="mt-4 whitespace-pre-line text-sm leading-7 text-white/65">{item.answer}</p>}</details>)}</div></div></section>}

      <section className="px-5 py-20 text-center sm:px-8 lg:px-12" style={{ background: `linear-gradient(135deg, ${dark}, #3d1d70)` }}><p className="text-xs font-bold uppercase tracking-[0.3em]" style={{ color: primary }}>Find your next step</p><h2 className="mx-auto mt-5 max-w-2xl text-4xl leading-tight sm:text-5xl">Make space for a more considered conversation.</h2><a href="#contact" className="mt-8 inline-flex rounded-full px-6 py-3 text-sm font-bold text-[#190d37]" style={{ backgroundColor: primary }}>Arrange a consultation</a></section>

      <section id="contact" className="bg-[#0e0623] px-5 py-20 sm:px-8 lg:px-12 lg:py-24"><div className="mx-auto grid max-w-[1180px] gap-12 lg:grid-cols-[.9fr_1.1fr]"><div><p className="text-xs font-bold uppercase tracking-[0.3em]" style={{ color: primary }}>{contact.eyebrow || 'Contact'}</p><h2 className="mt-5 text-4xl sm:text-5xl">{contact.title || 'Let’s connect'}</h2>{contact.message && <p className="mt-6 whitespace-pre-line text-lg leading-8 text-white/70">{contact.message}</p>}</div><div className="grid gap-8 sm:grid-cols-2"><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-white/50">Location</p><p className="mt-3 leading-7 text-white/80">{sections.contact.address && <>{sections.contact.address}<br /></>}{location || 'Location to be confirmed'}</p></div><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-white/50">Get in touch</p>{contactItems.length ? <div className="mt-3 space-y-2">{contactItems.map((item) => <a key={item.label} href={item.href} className="block break-words underline decoration-white/25 underline-offset-4">{item.value}</a>)}</div> : <p className="mt-3 text-white/60">Contact details to be confirmed</p>}</div></div></div>{site.contact_form?.enabled !== false && <form aria-label="Contact form preview" className="mx-auto mt-14 max-w-[1180px] border-t border-white/15 pt-8"><div className="grid gap-4 sm:grid-cols-2"><input disabled placeholder="Your name" className="border-b border-white/25 bg-transparent px-0 py-3 text-sm placeholder:text-white/45" /><input disabled placeholder="Your email" className="border-b border-white/25 bg-transparent px-0 py-3 text-sm placeholder:text-white/45" /></div><textarea disabled rows={4} placeholder="How can we help?" className="mt-4 w-full border-b border-white/25 bg-transparent px-0 py-3 text-sm placeholder:text-white/45" /><button type="button" disabled className="mt-5 rounded-full border border-white/30 px-5 py-3 text-sm font-bold text-white/75">Contact form preview</button></form>}</section>
    </main>
    <footer className="border-t border-white/10 bg-[#0e0623] px-5 py-9 sm:px-8 lg:px-12"><div className="mx-auto flex max-w-[1180px] flex-col gap-5 text-sm text-white/60 sm:flex-row sm:items-center sm:justify-between"><p className="font-semibold uppercase tracking-[0.12em] text-white">{initial.business_name}</p><p>{location}</p><div className="flex flex-wrap items-center gap-3">{socialLinks.map(([network, href]) => <UserSuppliedLink key={network} href={href} className="rounded-full border border-white/20 px-3 py-1 text-xs font-bold capitalize">{network === 'x' ? 'X' : network}</UserSuppliedLink>)}{contact.website && <UserSuppliedLink href={contact.website} className="underline underline-offset-4">{contact.website.replace(/^https?:\/\//, '')}</UserSuppliedLink>}</div></div></footer>
  </div>;
}
