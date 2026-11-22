import { resolvePage, enabledSection } from './pages';
import { sectionText, selectLanguage, type Language, type Website } from './model';

/** The caller supplies the complete site URL; templates know no product domain. */
export function publishedMetadata(site: Website, requested: Language, siteUrl: string, indexable = false, pagePath = '') {
  const language = selectLanguage(site, requested);
  const page=resolvePage(site,language,pagePath);
  if(!page) return {title:'Page not found',robots:{index:false,follow:false}};
  const hero = site.sections.find((section) => section.type === 'hero');
  const text = sectionText(site, hero?.id || 'hero', language);
  const section=page.type==='home' ? hero : enabledSection(site,page.type==='service'?'services':page.type);
  const content=section ? sectionText(site,section.id,language) : {};
  const pageText=page.itemId ? content.items?.[page.itemId] : content;
  const urlFor = (lang: Language) => { const url = new URL(siteUrl); url.pathname=url.pathname.replace(/\/$/,'')+(page.path?`/${page.path}`:'');url.searchParams.set('lang',lang);return url.toString(); };
  const heading=page.type==='home'?text.title:page.type==='service'?pageText?.title:page.label;
  const sourceSEO = site.seo?.[site.languages.primary], targetSEO = site.seo?.[language];
  const seoTitle = targetSEO?.title?.trim() || sourceSEO?.title?.trim();
  const seoDescription = targetSEO?.description?.trim() || sourceSEO?.description?.trim();
  return {
    title: page.type === 'home' && seoTitle ? seoTitle : heading ? `${heading.replace(/\n/g, ' ')} | ${site.shared.name}` : site.shared.name,
    description: (page.type === 'home' && seoDescription || pageText?.body || '').replace(/\n/g, ' ').slice(0, 160),
    robots: { index: indexable, follow: indexable },
    alternates: { canonical: urlFor(language), languages: { ...Object.fromEntries(site.languages.enabled.map((lang) => [lang, urlFor(lang)])), 'x-default': urlFor(site.languages.primary) } },
  };
}
