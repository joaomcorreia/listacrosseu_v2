'use client';
import { useEffect, useRef, type CSSProperties, type ComponentType } from 'react';
import { derivedPages, resolvePage, pageSections, sitePageUrl, enabledSection, type SitePage } from './pages';
import { PageNavigationContext } from './PageNavigation';
import { websiteLabels } from './languages';
import { Photo, Text } from './sections/common';
import './pages.css';
import HeroCarousel from './HeroCarousel';
import BackToTop from './BackToTop';
import { getPreset } from './presets';
import { safeMedia, selectLanguage, type Language, type SectionType, type Website } from './model';
import Header from './sections/Header';
import Hero from './sections/Hero';
import About from './sections/About';
import Services from './sections/Services';
import Gallery from './sections/Gallery';
import Highlights from './sections/Highlights';
import OpeningHours from './sections/OpeningHours';
import FAQ from './sections/FAQ';
import CTA from './sections/CTA';
import Contact from './sections/Contact';
import Footer from './sections/Footer';
import type { Editing, SectionProps } from './sections/common';
import SectionMotion from './SectionMotion';
import './website.css';
import './section-variants.css';
import './collection-variants.css';
import './empty-media.css';
import './home-services.css';
import './service-collection.css';
import './food-collection.css';
import './professional-collection.css';
import './final-collection.css';
import './shared-upgrade.css';
import './shared-treatments.css';

const RENDERERS: Record<Exclude<SectionType, 'header' | 'footer'>, ComponentType<SectionProps>> = { hero: Hero, about: About, services: Services, gallery: Gallery, highlights: Highlights, opening_hours: OpeningHours, faq: FAQ, cta: CTA, contact: Contact };

export default function WebsiteRenderer({ site, language: requested, onLanguageChange, editing, pagePath = '', basePath = '', onNavigate }: { site: Website; language: Language; onLanguageChange: (lang: Language) => void; editing?: Editing; pagePath?: string; basePath?: string; onNavigate?: (path: string, url: string) => void }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = root.current, header = element?.querySelector<HTMLElement>('.ge-sticky-header');
    if (!element || !header) return;
    const measure = () => element.style.setProperty('--ge-header-height', `${header.getBoundingClientRect().height}px`);
    const observer = new ResizeObserver(measure); observer.observe(header); measure();
    return () => observer.disconnect();
  }, [site.sections]);
  const language = selectLanguage(site, requested);
  const preset = getPreset(site.preset);
  const labels = websiteLabels(language);
  const pages = derivedPages(site,language);
  const page = resolvePage(site,language,pagePath);
  const href = (path: string) => sitePageUrl(basePath,path,language,Boolean(editing));
  const linkFor = (type: SitePage['type']) => pages.find(entry=>entry.type===type);
  const navigation = page ? {pages,current:page,href} : null;
  const tokens = Object.fromEntries(Object.entries(preset.tokens).map(([key, value]) => [`--ge-${key}`, value])) as CSSProperties;
  const render = (section: Website['sections'][number]) => {
    const defaults = preset.sections.find((entry) => entry.type === section.type);
    const appearance = { ...defaults?.appearance, ...section.appearance };
    const src = safeMedia(appearance.image ?? (['hero', 'cta'].includes(section.type) && !['image-right', 'industrial-split', 'premium-portrait', 'studio-portrait', 'cafe-welcome', 'street-counter', 'practice-introduction', 'creative-canvas', 'retail-display', 'active-studio', 'grooming-editorial', 'classic-welcome', 'local-modular'].includes(section.variant) ? site.shared.media[section.media[0]]?.src : '') ?? '');
    const style = { backgroundColor: appearance.background, color: appearance.foreground, textAlign:appearance.align, paddingBlock:appearance.spacing ? {compact:'40px',comfortable:'72px',generous:'104px'}[appearance.spacing] : undefined, '--ge-overlay': appearance.overlay ?? 0.45 } as CSSProperties;
    const props = { site, section, language, editing };
    if (section.type === 'header') return <div className="ge-sticky-header" key={section.id} style={{...style, backgroundColor: appearance.background || preset.tokens.background}} data-section={section.id} data-variant={section.variant}><Header {...props} onLanguageChange={onLanguageChange} /></div>;
    if (section.type === 'footer') return <div key={section.id} style={style} data-section={section.id} data-variant={section.variant}><Footer {...props} /></div>;
    const Component = RENDERERS[section.type];
    return <section key={section.id} id={section.id} data-section={section.id} data-variant={section.variant} className={`ge-section ge-${section.type}`} style={style} data-editor-section={editing ? section.id : undefined} onClick={editing ? (event)=>{if(!(event.target as HTMLElement).closest('[data-editable],a,button,input,select,summary'))editing.select({sectionId:section.id,field:'title'});} : undefined}>
      {editing && <button className="ge-edit-section" onClick={()=>editing.select({sectionId:section.id,field:'title'})}>Edit section</button>}
      {/* Native lazy loading prevents below-fold background images from loading eagerly. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {section.type !== 'hero' && src && <div className="ge-backdrop" aria-hidden="true"><img src={src} alt="" loading="lazy" fetchPriority="auto" decoding="async" /></div>}
      {section.type === 'hero' ? <HeroCarousel {...props} appearance={appearance} /> : <SectionMotion preset={site.preset} section={section}><Component {...props} /></SectionMotion>}
    </section>;
  };
  const enabled = site.sections.filter((section) => section.enabled);
  const content = page ? pageSections(site,page) : [];
  const services = enabledSection(site,'services');
  const detail = page?.type === 'service' && services && page.itemId;
  const treatment = page ? preset.pageVariants?.[page.type] || 'minimal' : 'minimal';
  return <PageNavigationContext.Provider value={navigation}><div ref={root} id="top" tabIndex={-1} className="generated-engine" lang={language} style={tokens} data-website-id={site.id} data-preset={site.preset} data-page={page?.type || 'missing'} data-page-treatment={treatment} onClick={event=>{
    if(!onNavigate || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button!==0) return;
    const anchor=(event.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
    if(!anchor || anchor.target || anchor.hasAttribute('download') || anchor.getAttribute('href')?.startsWith('#')) return;
    const next=pages.find(entry=>new URL(href(entry.path),location.origin).pathname===new URL(anchor.href).pathname && new URL(anchor.href).origin===location.origin);
    if(next){event.preventDefault();onNavigate(next.path,href(next.path));}
  }}>
    {enabled.filter((section) => section.type === 'header').map(render)}
    <main className="ge-pages-main">
      {!page ? <div className="ge-page-banner"><h1>{labels.pageNotFound}</h1><a href={href('')}>{labels.home}</a></div> : <>
        {page.type!=='home' && !detail && <div className="ge-page-banner"><p className="ge-eyebrow">{site.shared.name}</p><h1>{page.label}</h1></div>}
        {detail && services && <article className="ge-service-detail ge-container" data-section={services.id} style={{backgroundColor:services.appearance.background,color:services.appearance.foreground}}>
          <div><a href={href('services')}>{labels.services}</a><Text site={site} section={services} language={language} editing={editing} itemId={page.itemId} field="title" as="h1"/><Text site={site} section={services} language={language} editing={editing} itemId={page.itemId} field="body" as="p"/><p>{[site.shared.name,site.shared.city,site.shared.country].filter(Boolean).join(' / ')}</p>{linkFor('contact') && <a className="ge-button" href={href('contact')}>{labels.contact}</a>}</div>
          <Photo site={site} id={site.shared.offers[page.itemId!]?.mediaId} alt={page.label}/>
        </article>}
        {detail && content.some(s=>s.type==='services' && s.itemIds.length) && <h2 className="ge-related-title">{labels.relatedServices}</h2>}
        {content.filter(s=>s.type!=='services'||s.itemIds.length).map(section=><div key={section.id} className={page.type==='home' ? `ge-home-preview ge-home-${section.type}` : undefined}>
          {render(section)}
          {page.type==='home' && ['about','services','gallery'].includes(section.type) && <div className="ge-page-more"><a href={href(section.type)}>{section.type==='services'?labels.viewAllServices:section.type==='gallery'?labels.viewGallery:labels.about}</a></div>}
        </div>)}
      </>}
    </main>
    {enabled.filter((section) => section.type === 'footer').map(render)}<BackToTop language={language} />
  </div></PageNavigationContext.Provider>;
}
