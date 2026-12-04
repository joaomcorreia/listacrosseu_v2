'use client';

import { Fragment, type CSSProperties, type ReactNode } from 'react';
import UserSuppliedLink from '@/components/UserSuppliedLink';

export type MicroSiteAppearance = import('@/lib/micrositeAppearance').PublishedMicrositeAppearance;

type Section = { key: string; label: string };
const MAIN_NAVIGATION_ORDER = ['business', 'about', 'what_we_do', 'why_choose', 'photos', 'videos'];
const UTILITY_NAVIGATION_ORDER = ['hours', 'faq', 'contact'];
type Props = {
  active: string;
  sections: Section[];
  appearance: MicroSiteAppearance;
  direction: 'next' | 'previous';
  onSelect: (key: string) => void;
  identity?: ReactNode;
  pageTitle?: ReactNode;
  editorAction?: ReactNode;
  editorCanvasAction?: ReactNode;
  identityClassName?: string;
  compact?: boolean;
  editorMode?: boolean;
  website?: string;
  navigationLabel?: string;
  languageSelector?: ReactNode;
  homepageLayout?: boolean;
  utilityNavigationLabel?: string;
  mainNavigationLabel?: string;
  hideSectionNavigation?: boolean;
  children: ReactNode;
};

export default function MicroSiteFrame({ active, sections, appearance, direction, onSelect, identity, pageTitle, identityClassName, editorAction, editorCanvasAction, compact = false, editorMode = false, website, navigationLabel = 'MicroSite sections', languageSelector, homepageLayout = false, utilityNavigationLabel = 'Business quick links', mainNavigationLabel = 'Main navigation', hideSectionNavigation = false, children }: Props) {
  const image = appearance.background_image;
  const overlayColor = appearance.overlay_color || '#0F172A';
  const appearanceBackground = appearance.background_mode === 'gradient'
    ? `linear-gradient(${appearance.gradient_direction || 'to bottom'}, ${appearance.gradient_color_1 || '#0F172A'}, ${appearance.gradient_color_2 || '#2563EB'})`
    : appearance.background_mode !== 'color' && image ? `url(${JSON.stringify(image)})` : undefined;
  const stageStyle = {
    backgroundColor: appearance.background_color || '#0F172A',
    backgroundImage: appearanceBackground,
    backgroundPosition: 'center',
    backgroundSize: 'cover',
  };
  const frameStyle = {
    borderWidth: appearance.border_width,
    color: appearance.body_text_color || appearance.text_color,
    backgroundColor: 'transparent',
    borderColor: appearance.border_color || '#2563EB',
    '--microsite-link-color': appearance.link_color || appearance.body_text_color || appearance.text_color || '#FFFFFF',
    '--microsite-link-hover-color': appearance.link_hover_color || appearance.link_color || appearance.body_text_color || appearance.text_color || '#FFFFFF',
  } as CSSProperties;
  // Public MicroSites use explicit homepage and inner-page header variants.
  const compactPublicHeader = Boolean(identity && !editorMode);
  const headerVariant = homepageLayout ? 'homepage' : 'inner';
  const utilitySections = UTILITY_NAVIGATION_ORDER.map((key) => sections.find((section) => section.key === key)).filter((section): section is Section => Boolean(section));
  const mainSections = MAIN_NAVIGATION_ORDER.map((key) => sections.find((section) => section.key === key)).filter((section): section is Section => Boolean(section));
  const sectionLink = (section: Section) => <button key={section.key} type="button" aria-current={active === section.key ? 'page' : undefined} onClick={() => onSelect(section.key)} className={`shrink-0 cursor-pointer whitespace-nowrap rounded-sm py-1 underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current ${active === section.key ? 'underline' : 'opacity-85 hover:opacity-100'}`}>{section.label}</button>;

  return <section data-microsite-stage data-microsite-section={active} data-microsite-editor={editorMode ? 'true' : undefined} className={`relative isolate flex w-full items-stretch justify-center overflow-hidden bg-cover bg-center bg-no-repeat px-3 py-3 sm:px-5 sm:py-5 ${compact ? 'h-auto min-h-[420px]' : 'h-[560px] sm:h-[640px] lg:h-[720px]'} ${editorMode ? 'microsite-editor-stage' : ''}`} style={stageStyle}>
    {editorMode && editorCanvasAction && <div className="absolute right-3 top-3 z-30">{editorCanvasAction}</div>}
    <div data-microsite-card className={`relative z-10 flex w-full max-w-[980px] flex-col overflow-hidden rounded-[26px] border-4 text-white sm:w-[80%] lg:w-[64%] ${compact ? 'min-h-[390px]' : 'h-full'}`} style={frameStyle}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0" style={{ backgroundColor: overlayColor, opacity: Math.max(0, Math.min(1, appearance.overlay_opacity ?? 0.72)) }} />
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
      {hideSectionNavigation ? null : compactPublicHeader ? <nav aria-label={navigationLabel} data-microsite-compact-branding data-microsite-header-variant={headerVariant} className="mx-auto flex w-full max-w-[980px] min-w-0 flex-col px-3 pt-2 sm:px-4 sm:pt-3">
        <div data-microsite-navigation-row="utility" className="flex min-w-0 flex-col gap-1 border-b border-current/20 pb-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          {!homepageLayout && identity && <div data-microsite-inner-identity className="flex min-w-0 flex-1 items-center">{identity}</div>}
          <div data-microsite-header-controls className="ml-auto flex min-w-0 shrink-0 flex-col items-end gap-0.5">
            {languageSelector && <div data-microsite-language-control>{languageSelector}</div>}
            {utilitySections.length > 0 && <div role="group" aria-label={utilityNavigationLabel} data-microsite-utility-links className="flex min-w-0 flex-wrap items-center justify-end gap-x-2 px-1 py-0.5 text-[10px] font-black uppercase tracking-wide sm:max-w-full sm:text-xs">{utilitySections.map((section, index) => <Fragment key={section.key}>{index > 0 && <span aria-hidden="true" className="shrink-0 text-current/40">|</span>}{sectionLink(section)}</Fragment>)}</div>}
          </div>
        </div>
        {mainSections.length > 0 && <div data-microsite-navigation-row="main" className="flex min-w-0 justify-center border-b border-current/20 py-1">
          <div data-microsite-main-links role="group" aria-label={mainNavigationLabel} className="mx-auto flex w-full min-w-0 flex-nowrap items-center justify-center gap-x-3 overflow-x-auto whitespace-nowrap px-1 py-1 text-[10px] font-black uppercase tracking-wide sm:gap-x-6 sm:text-sm">{mainSections.map(sectionLink)}</div>
        </div>}
      </nav> : <nav aria-label={navigationLabel} className="flex flex-wrap justify-center gap-x-4 gap-y-2 px-7 pt-7 text-xs font-black uppercase tracking-wide sm:text-sm">
        {sections.map((section) => <button key={section.key} type="button" aria-current={active === section.key ? 'page' : undefined} onClick={() => onSelect(section.key)} className={`cursor-pointer ${active === section.key ? 'underline underline-offset-4' : 'opacity-85 hover:opacity-100'}`}>{section.label}</button>)}
      </nav>}
      {editorAction && <div className="shrink-0 px-6 pt-2 text-center">{editorAction}</div>}
      {identity && !compactPublicHeader && !homepageLayout && <div className={`shrink-0 px-6 pt-3 text-center ${identityClassName || ''}`}>{identity}</div>}
      {pageTitle && <div className="shrink-0 px-6 pt-4 text-center">{pageTitle}</div>}
      <div key={active} data-microsite-text-content className={`micro-site-section-transition flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto text-center motion-reduce:animate-none ${compact ? 'items-start justify-center px-6 py-4 sm:px-10' : 'items-center justify-center px-6 py-3'}`} style={{ animationName: direction === 'next' ? 'micro-site-enter-next' : 'micro-site-enter-previous', animationDuration: '420ms', animationTimingFunction: 'ease-out', '--microsite-body-color': appearance.body_text_color || appearance.text_color || '#FFFFFF', '--microsite-heading-color': appearance.heading_color || appearance.text_color || '#FFFFFF', '--microsite-link-color': appearance.link_color || appearance.body_text_color || appearance.text_color || '#FFFFFF', '--microsite-link-hover-color': appearance.link_hover_color || appearance.link_color || appearance.body_text_color || appearance.text_color || '#FFFFFF' } as CSSProperties}>
        {children}
      </div>
      {website && <div className="mt-auto shrink-0 border-t border-white/20 px-7 pb-7 pt-3 text-center text-sm"><UserSuppliedLink href={website} className="inline-block max-w-full cursor-pointer truncate underline">{website}</UserSuppliedLink></div>}
      </div>
    </div>
    <style jsx global>{`[data-microsite-text-content] { color: var(--microsite-body-color); } [data-microsite-text-content] :where(:not(svg):not(svg *):not([data-microsite-preserve-color])) { color: var(--microsite-body-color) !important; } [data-microsite-text-content] h1, [data-microsite-text-content] h2, [data-microsite-text-content] h3, [data-microsite-text-content] h4 { color: var(--microsite-heading-color) !important; } [data-microsite-text-content] a { color: var(--microsite-link-color) !important; } [data-microsite-text-content] a:hover, [data-microsite-text-content] a:focus-visible { color: var(--microsite-link-hover-color) !important; } [data-microsite-card] a { color: var(--microsite-link-color) !important; } [data-microsite-card] a:hover, [data-microsite-card] a:focus-visible { color: var(--microsite-link-hover-color) !important; } @keyframes micro-site-enter-next { from { opacity: 0; transform: translateX(1.25rem); } to { opacity: 1; transform: translateX(0); } } @keyframes micro-site-enter-previous { from { opacity: 0; transform: translateX(-1.25rem); } to { opacity: 1; transform: translateX(0); } } @media (prefers-reduced-motion: reduce) { .micro-site-section-transition { animation: none !important; } }`}</style>
  </section>;
}
