import { normalizeWebsiteLanguage, isWebsiteLanguage, type Language } from './languages';
import type { Motion } from './motion';
export { LANGUAGE_NAMES } from './languages';
export type { Language } from './languages';
export const SECTION_TYPES = ['header', 'hero', 'about', 'services', 'gallery', 'highlights', 'opening_hours', 'faq', 'cta', 'contact', 'footer'] as const;
export type SectionType = typeof SECTION_TYPES[number];
export type Appearance = { background?: string; image?: string; overlay?: number; foreground?: string; align?:'left'|'center'|'right'; spacing?:'compact'|'comfortable'|'generous' };
export type HeroSlide = { id: string; mediaId?: string; target?: string };
export type Section = { id: string; type: SectionType; enabled: boolean; variant: string; media: string[]; itemIds: string[]; appearance: Appearance; motion?:Motion; slides?: HeroSlide[] };
export type SectionText = { eyebrow?: string; title?: string; body?: string; action?: string; items?: Record<string, { title: string; body: string; eyebrow?: string; action?: string }> };
export type Website = {
  schemaVersion: 2;
  id: string;
  preset: string;
  logoMediaId?: string;
  translationMeta?: Partial<Record<Language, Record<string, 'generated' | 'owner-edited'>>>;
  seo?: Partial<Record<Language, { title?: string; description?: string }>>;
  languages: { primary: Language; enabled: Language[] };
  shared: {
    name: string; logo: string; address: string; city: string; country: string;
    phone: string; whatsapp: string; email: string;
    location: { latitude: number | null; longitude: number | null };
    social: Record<string, string>;
    media: Record<string, { src: string }>;
    offers: Record<string, { price: number | null; currency: string; mediaId?: string }>;
    hours: Array<{ day: number; opens: string; closes: string; closed: boolean; label?: string; note?: string }>;
  };
  sections: Section[];
  localized: Partial<Record<Language, Record<string, SectionText>>>;
};
export type Preset = {
  pageVariants?: import('./pages').PageVariants;
  id: string; name: string;
  tokens: { background: string; foreground: string; accent: string; headingFont: string; bodyFont: string; maxWidth: string; sectionSpace: string; headingWeight?: string; border?: string; radius?: string };
  sections: Array<{ type: SectionType; variant: string; appearance: Appearance; enabled?: boolean }>;
};

export function selectLanguage(site: Website, requested: unknown): Language {
  const language = normalizeWebsiteLanguage(requested);
  return language && site.languages.enabled.includes(language) ? language : site.languages.primary;
}

/** Missing or blank target fields fall back independently to the source. */
export function sectionText(site: Website, sectionId: string, language: Language): SectionText {
  const primary = site.localized[site.languages.primary]?.[sectionId] || {};
  const translated = site.localized[selectLanguage(site, language)]?.[sectionId] || {};
  const ids = new Set([...Object.keys(primary.items || {}), ...Object.keys(translated.items || {})]);
  const nonblank = (text: SectionText) => Object.fromEntries(Object.entries(text).filter(([key, value]) => key !== 'items' && typeof value === 'string' && value.trim()));
  const items = Object.fromEntries([...ids].map((id) => [id, { title: '', body: '', ...primary.items?.[id], ...nonblank(translated.items?.[id] || {}) }]));
  return { ...primary, ...nonblank(translated), items };
}

export function setLanguages(site: Website, primary: Language, enabled: Language[]): Website {
  const unique = Array.from(new Set([primary, ...enabled]));
  if (!unique.every(isWebsiteLanguage)) throw new Error('Choose a registered website language.');
  if (unique.length > 4) throw new Error('A website supports at most four enabled languages.');
  // Disabled translations are retained so switching products never destroys content.
  return { ...site, languages: { primary, enabled: unique }, localized: site.localized[primary] ? site.localized : { ...site.localized, [primary]: {} } };
}

export type TextTarget = { sectionId: string; field: 'eyebrow' | 'title' | 'body' | 'action'; itemId?: string };
export function readText(site: Website, language: Language, target: TextTarget): string {
  const text = sectionText(site, target.sectionId, language);
  return String(target.itemId ? text.items?.[target.itemId]?.[target.field] || '' : text[target.field] || '');
}
export function writeText(site: Website, language: Language, target: TextTarget, value: string): Website {
  const content = site.localized[language] || {};
  const section = content[target.sectionId] || {};
  const updated = target.itemId
    ? { ...section, items: { ...section.items, [target.itemId]: { title: '', body: '', ...section.items?.[target.itemId], [target.field]: value } } }
    : { ...section, [target.field]: value };
  const key = JSON.stringify([target.sectionId, ...(target.itemId ? ['items', target.itemId] : []), target.field]);
  return { ...site, translationMeta: { ...site.translationMeta, [language]: { ...site.translationMeta?.[language], [key]: 'owner-edited' } }, localized: { ...site.localized, [language]: { ...content, [target.sectionId]: updated } } } as Website;
}

export function moveSection(site: Website, id: string, direction: -1 | 1): Website {
  const sections = [...site.sections];
  const index = sections.findIndex((section) => section.id === id);
  const destination = index + direction;
  // Semantic document landmarks stay at the edges; content sections can move freely.
  if (index <= 0 || index >= sections.length - 1 || destination <= 0 || destination >= sections.length - 1) return site;
  [sections[index], sections[destination]] = [sections[destination], sections[index]];
  return { ...site, sections };
}

export function applyPreset(site: Website, preset: Preset): Website {
  const existing = new Map(site.sections.map((section) => [section.type, section]));
  const sections = preset.sections.map((defaults) => {
    const previous = existing.get(defaults.type);
    return {
      id: previous?.id || defaults.type, type: defaults.type,
      enabled: previous?.enabled ?? defaults.enabled ?? true,
      media: previous?.media || [], itemIds: previous?.itemIds || [],
      variant: defaults.variant, appearance: previous?.appearance || {}, ...(previous?.motion ? {motion:previous.motion}:{}), ...(previous?.slides ? {slides:previous.slides}:{}),
    };
  });
  // Keep content for sections absent from a new preset, disabled at the end of main.
  const absent = site.sections.filter((section) => !preset.sections.some((entry) => entry.type === section.type)).map((section) => ({ ...section, enabled: false }));
  sections.splice(Math.max(0, sections.length - 1), 0, ...absent);
  return { ...site, preset: preset.id, sections };
}

export function safeMedia(value: string): string {
  if (/^\/(?!\/)/.test(value) || /^data:image\/(png|jpeg|webp);base64,/.test(value)) return value;
  return '';
}
