import type { HeroSlide, Section, Website } from './model';

/** Old drafts retain their original hero content and image as the primary slide. */
export function heroSlides(section: Section): HeroSlide[] {
  return section.slides?.length ? section.slides.slice(0, 4) : [{ id: 'primary' }];
}

export function safeAction(value: string): string {
  if (/[\\\s]/.test(value)) return '';
  if (/^#[a-zA-Z][\w-]*$/.test(value) || /^\/(?!\/)[^\s\\]*$/.test(value)) return value;
  if (/^(mailto:[^\s@]+@[^\s@]+|tel:\+?[\d ()-]+)$/.test(value)) return value;
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

export function updateHeroSlide(site: Website, sectionId: string, id: string, patch: Partial<HeroSlide>): Website {
  return { ...site, sections: site.sections.map(section => section.id === sectionId
    ? { ...section, slides: heroSlides(section).map(slide => slide.id === id ? { ...slide, ...patch, id } : slide) }
    : section) };
}

export function addHeroSlide(site: Website, sectionId: string, id: string): Website {
  return { ...site, sections: site.sections.map(section => {
    if (section.id !== sectionId || section.type !== 'hero') return section;
    const slides = heroSlides(section);
    if (slides.length >= 4 || slides.some(slide => slide.id === id)) return section;
    return { ...section, slides: [...slides, { id }] };
  }) };
}

export const SPLIT_HERO_VARIANTS = ['image-right', 'industrial-split', 'premium-portrait', 'studio-portrait', 'cafe-welcome', 'street-counter', 'practice-introduction', 'creative-canvas', 'retail-display', 'active-studio', 'grooming-editorial', 'classic-welcome', 'local-modular'];
