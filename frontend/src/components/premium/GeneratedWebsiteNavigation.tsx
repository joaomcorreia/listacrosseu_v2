'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { GeneratedWebsitePage } from './generated-page-schema';
import { userLinkAttributes } from '@/components/UserSuppliedLink';

export type GeneratedWebsiteNavigationLink = {
  id: GeneratedWebsitePage;
  label: string;
  href: string;
  available: boolean;
};

type Props = {
  businessName: string;
  logo?: string;
  links: GeneratedWebsiteNavigationLink[];
  activePage: GeneratedWebsitePage;
  homeHref: string;
  contactHref: string;
  contactLabel: string;
  primary: string;
  homepage: boolean;
  previewMode?: boolean;
  languageControl?: ReactNode;
  supplementaryLinks?: Array<{ label: string; href: string }>;
};

export default function GeneratedWebsiteNavigation({ businessName, logo, links, activePage, homeHref, contactHref, contactLabel, primary, homepage, previewMode = false, languageControl, supplementaryLinks = [] }: Props) {
  const [scrolled, setScrolled] = useState(!homepage);
  const [mobileOpen, setMobileOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!homepage) return;
    const update = () => {
      const previewAtViewportTop = (headerRef.current?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY) <= 24;
      setScrolled(previewMode ? previewAtViewportTop : window.scrollY > 24);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [homepage, previewMode]);

  const settled = !homepage || scrolled;
  const available = links.filter((link) => link.available && link.id !== 'home');
  // The editor preview has ListAcrossEU controls above the Website itself. Keep
  // its navigation within that preview, while the public homepage stays fixed
  // to the browser viewport as before. The negative margin retains the Hero
  // behind the transparent navigation without adding blank space above it.
  const shell = homepage ? (previewMode ? 'sticky top-0 -mb-16' : 'fixed inset-x-0 top-0') : 'sticky top-0';
  const surface = settled ? 'border-b border-slate-200/90 bg-white/95 text-slate-900 shadow-sm backdrop-blur' : 'border-b border-white/10 bg-transparent text-white';
  const linkClass = settled ? 'hover:text-slate-950' : 'text-white/90 hover:text-white';

  return <header ref={headerRef} className={shell + ' z-40 transition-[background-color,color,border-color,box-shadow] duration-200 motion-reduce:transition-none ' + surface} data-generated-website-navigation="canonical">
    <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-5 py-3 sm:px-6 lg:px-8">
      <a href={homeHref} className="flex min-w-0 items-center gap-3 text-base font-black tracking-tight sm:text-lg" aria-label={'Return to ' + businessName + ' home'}>{logo && <img src={logo} alt="" className="h-9 max-w-12 shrink-0 object-contain sm:h-10" />}<span className="truncate">{businessName}</span></a>
      <nav aria-label="Website pages" className="hidden min-w-0 items-center gap-5 text-sm font-semibold lg:flex">{available.map((link) => <a key={link.id} href={link.href} aria-current={activePage === link.id ? 'page' : undefined} className={'truncate transition-colors motion-reduce:transition-none ' + linkClass}>{link.label}</a>)}</nav>
      <div className="hidden items-center gap-3 lg:flex">{languageControl}{supplementaryLinks.slice(0, 2).map((link) => <a key={link.label} href={link.href} {...userLinkAttributes(link.href)} className={'text-xs font-bold transition-colors motion-reduce:transition-none ' + linkClass}>{link.label}</a>)}<a href={contactHref} className="rounded-full px-4 py-2 text-sm font-black text-white shadow-sm" style={{ backgroundColor: primary }}>{contactLabel}</a></div>
      <div className="flex items-center gap-2 lg:hidden"><a href={contactHref} className="rounded-full px-3 py-2 text-xs font-black text-white" style={{ backgroundColor: primary }}>{contactLabel}</a><button type="button" onClick={() => setMobileOpen((open) => !open)} aria-expanded={mobileOpen} aria-controls="generated-website-mobile-navigation" className={'rounded border px-3 py-2 text-xs font-black ' + (settled ? 'border-slate-300' : 'border-white/40')}>Menu</button></div>
    </div>
    {mobileOpen && <nav id="generated-website-mobile-navigation" aria-label="Website pages" className={settled ? 'border-t border-slate-200 bg-white px-5 py-4 text-slate-900 lg:hidden' : 'border-t border-white/15 bg-slate-950/90 px-5 py-4 text-white backdrop-blur lg:hidden'}><div className="mx-auto flex max-w-7xl flex-col gap-3 text-sm font-bold">{available.map((link) => <a key={link.id} href={link.href} aria-current={activePage === link.id ? 'page' : undefined} onClick={() => setMobileOpen(false)}>{link.label}</a>)}{languageControl}{supplementaryLinks.map((link) => <a key={link.label} href={link.href} {...userLinkAttributes(link.href)}>{link.label}</a>)}</div></nav>}
  </header>;
}
