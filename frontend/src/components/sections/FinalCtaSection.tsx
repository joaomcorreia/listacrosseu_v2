import { isSupportedLanguage, normalizeLang, SUPPORTED_LANGS } from '@/lib/lang';
import { localizedPath, localizedSegment, type SemanticRouteId } from '@/lib/localized-routes';

interface Section {
  id: number;
  key: string;
  type: string;
  title: string;
  subtitle: string;
  cta_label: string;
  cta_href: string;
  cta_secondary_label: string;
  cta_secondary_href: string;
  settings: Record<string, any>;
}

interface FinalCtaSectionProps {
  section: Section;
  lang?: string;
}

const LOCALIZED_CTA_ROUTES = ['about', 'categories', 'countries'] as const satisfies readonly SemanticRouteId[];

function publicCtaRoute(segment: string): (typeof LOCALIZED_CTA_ROUTES)[number] | null {
  for (const language of SUPPORTED_LANGS) {
    const route = LOCALIZED_CTA_ROUTES.find((candidate) => localizedSegment(language, candidate) === segment);
    if (route) return route;
  }
  return null;
}

export function localizeFinalCtaHref(href: string, lang?: string): string {
  if (!lang || !href.startsWith('/') || href.startsWith('//')) return href;

  const suffixIndex = href.search(/[?#]/);
  const pathname = suffixIndex < 0 ? href : href.slice(0, suffixIndex);
  const suffix = suffixIndex < 0 ? '' : href.slice(suffixIndex);
  const segments = pathname.split('/').filter(Boolean);

  if (segments.length === 0) return `${localizedPath(lang, 'home')}${suffix}`;

  const hasLocalePrefix = isSupportedLanguage(segments[0]);
  const routeIndex = hasLocalePrefix ? 1 : 0;
  const routeSegment = segments[routeIndex];

  if (routeSegment && segments.length === routeIndex + 1) {
    const route = publicCtaRoute(routeSegment);
    if (route) return `${localizedPath(lang, route)}${suffix}`;
  }

  if (hasLocalePrefix) {
    const remainingPath = segments.slice(1).join('/');
    return remainingPath
      ? `/${normalizeLang(lang)}/${remainingPath}${suffix}`
      : `${localizedPath(lang, 'home')}${suffix}`;
  }

  return href;
}

export function FinalCtaSection({ section, lang }: FinalCtaSectionProps) {
  const primaryHref = localizeFinalCtaHref(section.cta_href, lang);
  const secondaryHref = localizeFinalCtaHref(section.cta_secondary_href, lang);
  
  return (
    <section className="py-20 bg-gradient-to-r from-blue-600 to-blue-700 text-white relative overflow-hidden">
      {/* Background decoration */}
      <div className="absolute inset-0">
        <div className="absolute top-0 left-0 w-full h-full bg-gradient-to-br from-black/10 to-black/20"></div>
        <div className="absolute -top-24 -right-24 w-48 h-48 bg-white/10 rounded-full"></div>
        <div className="absolute -bottom-16 -left-16 w-32 h-32 bg-white/10 rounded-full"></div>
      </div>
      
      <div className="relative mx-auto max-w-4xl px-4 text-center">
        <h2 className="text-4xl md:text-5xl font-bold mb-6">
          {section.title}
        </h2>
        {section.subtitle && (
          <p className="text-xl md:text-2xl text-blue-100 mb-8 max-w-2xl mx-auto leading-relaxed">
            {section.subtitle}
          </p>
        )}
        
        <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
          {section.cta_label && (
            <a 
              href={primaryHref}
              className="group bg-white text-blue-700 px-8 py-4 rounded-lg font-semibold text-lg hover:bg-blue-50 transition-all duration-300 shadow-lg hover:shadow-xl transform hover:-translate-y-1"
            >
              <span className="flex items-center gap-2">
                {section.cta_label}
                <svg className="w-5 h-5 group-hover:translate-x-1 transition-transform" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10.293 3.293a1 1 0 011.414 0l6 6a1 1 0 010 1.414l-6 6a1 1 0 01-1.414-1.414L14.586 11H3a1 1 0 110-2h11.586l-4.293-4.293a1 1 0 010-1.414z" clipRule="evenodd"/>
                </svg>
              </span>
            </a>
          )}
          
          {section.cta_secondary_label && (
            <a 
              href={secondaryHref}
              className="border-2 border-white text-white px-8 py-4 rounded-lg font-semibold text-lg hover:bg-white hover:text-blue-700 transition-all duration-300"
            >
              {section.cta_secondary_label}
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
