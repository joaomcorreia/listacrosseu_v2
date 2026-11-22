'use client';

import { type ReactNode } from 'react';
import type { GeneratedAppearanceSection, GeneratedWebsite, GeneratedAppearanceOverride } from './generated-page-schema';
import { appearanceFor } from './generated-website-appearance';
export { appearanceFor, normalizeAppearance } from './generated-website-appearance';

export const HOMEPAGE_APPEARANCE_SECTIONS: readonly { key: GeneratedAppearanceSection; label: string }[] = [
  { key: 'hero', label: 'Hero' }, { key: 'about', label: 'About' }, { key: 'services', label: 'Services / Products' },
  { key: 'gallery', label: 'Gallery' }, { key: 'why_choose', label: 'Why Choose Us' }, { key: 'opening_hours', label: 'Opening Hours' },
  { key: 'faq', label: 'FAQ' }, { key: 'cta', label: 'CTA' }, { key: 'contact', label: 'Contact' }, { key: 'location', label: 'Location' },
];

const selectors: Record<GeneratedAppearanceSection, string> = {
  hero: 'main > section:first-child', about: '#about', services: '#services, #menu', gallery: '#gallery, #projects',
  why_choose: '#why-choose', opening_hours: '#opening-hours', faq: '#faq', cta: '#cta', contact: '#contact', location: '#location',
};

export function GeneratedWebsiteAppearanceLayer({ website, page, children }: { website: GeneratedWebsite; page: string; children: ReactNode }) {
  const active = appearanceFor(website, page);
  const rules: string[] = [];
  if (page === 'home') {
    for (const [key, override] of Object.entries(active) as Array<[GeneratedAppearanceSection, GeneratedAppearanceOverride]>) {
      const selector = selectors[key];
      if (!selector) continue;
      if (override?.color) rules.push(`${selector}{background-color:${override.color}!important;background-image:none!important}`);
      if (override?.image) rules.push(`${selector}{background-image:url("${override.image.replace(/"/g, '%22')}")!important;background-size:cover;background-position:center}`);
      if (override?.animation) { const names: Record<string, string> = { fade: 'generated-appearance-fade', 'slide-up': 'generated-appearance-slide-up', 'slide-left': 'generated-appearance-slide-left', 'slide-right': 'generated-appearance-slide-right', zoom: 'generated-appearance-zoom', none: 'none' }; const durations: Record<string, string> = { fast: '350ms', normal: '650ms', slow: '1000ms' }; rules.push(`${selector}{animation:${names[override.animation]} ${durations[override.speed || 'normal']} ${override.easing || 'ease'} both}`); }
    }
  } else {
    const inner = active as { hero?: GeneratedAppearanceOverride; body?: GeneratedAppearanceOverride };
    if (inner.hero?.color) rules.push('main > section:first-child{background-color:' + inner.hero.color + '!important;background-image:none!important}');
    if (inner.hero?.image) rules.push('main > section:first-child{background-image:url("' + inner.hero.image.replace(/"/g, '%22') + '")!important;background-size:cover;background-position:center}');
    if (inner.hero?.animation) { const names: Record<string, string> = { fade: 'generated-appearance-fade', 'slide-up': 'generated-appearance-slide-up', 'slide-left': 'generated-appearance-slide-left', 'slide-right': 'generated-appearance-slide-right', zoom: 'generated-appearance-zoom', none: 'none' }; const durations: Record<string, string> = { fast: '350ms', normal: '650ms', slow: '1000ms' }; rules.push(`main > section:first-child{animation:${names[inner.hero.animation]} ${durations[inner.hero.speed || 'normal']} ${inner.hero.easing || 'ease'} both}`); }
    if (inner.body?.color) rules.push('main{background-color:' + inner.body.color + '!important}');
    if (inner.body?.animation) { const names: Record<string, string> = { fade: 'generated-appearance-fade', 'slide-up': 'generated-appearance-slide-up', 'slide-left': 'generated-appearance-slide-left', 'slide-right': 'generated-appearance-slide-right', zoom: 'generated-appearance-zoom', none: 'none' }; const durations: Record<string, string> = { fast: '350ms', normal: '650ms', slow: '1000ms' }; rules.push(`main{animation:${names[inner.body.animation]} ${durations[inner.body.speed || 'normal']} ${inner.body.easing || 'ease'} both}`); }
  }
  return <div className="generated-website-appearance-layer" data-generated-page={page}>
    {rules.length > 0 && <style>{rules.map((rule) => `.generated-website-appearance-layer > * ${rule}`).join('')}</style>}
    {children}
  </div>;
}
