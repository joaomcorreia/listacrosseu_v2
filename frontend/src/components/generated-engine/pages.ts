import { sectionText, type Language, type Section, type Website } from './model';
import { websiteLabels } from './languages';
export const PAGE_TYPES = ['home','about','services','service','gallery','contact'] as const;
export type PageType = typeof PAGE_TYPES[number];
export type SitePage = { type: PageType; path: string; label: string; itemId?: string };
export type PageTreatment = 'ledger' | 'panels' | 'feature' | 'minimal' | 'editorial';
export type PageVariants = Record<PageType, PageTreatment>;
export const enabledSection = (site: Website, type: Section['type']) => site.sections.find(s => s.type === type && s.enabled);
// The stable item ID is the slug. Names may change or repeat without moving URLs.
export const serviceSlug = (id: string) => /^[a-zA-Z0-9_-]+$/.test(id) ? `offer-${id}` : `encoded-${Array.from(new TextEncoder().encode(id), byte => byte.toString(16).padStart(2,'0')).join('')}`;
export function serviceIds(site: Website): string[] {
  const section = enabledSection(site, 'services');
  return section ? section.itemIds.filter(id => site.languages.enabled.some(lang => {
    const text = sectionText(site, section.id, lang).items?.[id];
    return Boolean(text?.title.trim());
  })) : [];
}
export function galleryIds(site: Website): string[] {
  const gallery = enabledSection(site, 'gallery');
  return gallery ? gallery.media.filter(id => Boolean(site.shared.media[id]?.src)) : [];
}
export function derivedPages(site: Website, language: Language): SitePage[] {
  const labels = websiteLabels(language), pages: SitePage[] = [{type:'home',path:'',label:labels.home}];
  const about = enabledSection(site, 'about');
  if (about && site.languages.enabled.some(lang => Boolean(sectionText(site,about.id,lang).body?.trim()))) pages.push({type:'about',path:'about',label:labels.pageAbout});
  const ids = serviceIds(site), services = enabledSection(site,'services');
  if (ids.length || services && site.languages.enabled.some(lang => sectionText(site,services.id,lang).body?.trim())) pages.push({type:'services',path:'services',label:labels.pageServices});
  if (galleryIds(site).length) pages.push({type:'gallery',path:'gallery',label:labels.gallery});
  const data=site.shared;
  if ((enabledSection(site,'faq')?.itemIds.length || enabledSection(site,'opening_hours') && data.hours.length) || enabledSection(site,'contact') && (data.phone || data.email || data.whatsapp || data.address || data.city || data.country || Object.values(data.social).some(Boolean) || (data.location.latitude != null && data.location.longitude != null) || data.hours.length)) pages.push({type:'contact',path:'contact',label:labels.pageContact});
  if(services) for(const id of ids) pages.push({type:'service',path:`services/${serviceSlug(id)}`,label:sectionText(site,services.id,language).items?.[id]?.title || sectionText(site,services.id,site.languages.primary).items?.[id]?.title || '',itemId:id});
  return pages;
}
export function resolvePage(site: Website, language: Language, path = ''): SitePage | undefined {
  return derivedPages(site,language).find(p => p.path === path.replace(/^\/+|\/+$/g,''));
}
export function pageSections(site: Website, page: SitePage): Section[] {
  const allowed: Record<PageType,string[]> = {home:['hero','about','services','gallery','highlights','cta'],about:['about','highlights','gallery','cta'],services:['services','cta'],service:['services','cta'],gallery:['gallery','cta'],contact:['contact','opening_hours','faq','cta']};
  const pages=derivedPages(site,site.languages.primary);
  return site.sections.filter(s => s.enabled && allowed[page.type].includes(s.type)).filter(s => !['about','services','gallery'].includes(s.type) || pages.some(p=>p.type===s.type)).map(s => {
    if(s.type==='services') return {...s,itemIds:page.type==='service' ? serviceIds(site).filter(id=>id!==page.itemId).slice(0,3) : page.type==='home' ? serviceIds(site).slice(0,3) : serviceIds(site)};
    if(s.type==='gallery') return {...s,media:page.type==='gallery' ? galleryIds(site) : galleryIds(site).slice(0,3)};
    return s;
  });
}
export function sitePageUrl(base: string, path: string, language: Language, editor = false): string {
  return `${base.replace(/\/$/,'')}${path ? `/${path}` : base.replace(/\/$/,'') ? '' : '/'}?lang=${encodeURIComponent(language)}${editor?'&editor=1':''}`;
}
