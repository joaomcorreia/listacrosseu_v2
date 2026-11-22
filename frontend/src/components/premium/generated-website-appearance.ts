import type { GeneratedAppearanceAnimation, GeneratedAppearanceEasing, GeneratedAppearanceOverride, GeneratedAppearanceSpeed, GeneratedWebsite, GeneratedWebsiteAppearance } from './generated-page-schema';

const HEX = /^#[0-9a-f]{6}$/i;

export function normalizeAppearance(value: unknown): GeneratedWebsiteAppearance {
  if (!value || typeof value !== 'object') return {};
  const source = value as Record<string, unknown>;
  const cleanGroup = (group: unknown, allowed: readonly string[]) => {
    if (!group || typeof group !== 'object') return {};
    return Object.fromEntries(Object.entries(group as Record<string, unknown>).flatMap(([key, raw]) => {
      if (!allowed.includes(key) || !raw || typeof raw !== 'object') return [];
      const item = raw as Record<string, unknown>;
      const next: GeneratedAppearanceOverride = {};
      if (typeof item.color === 'string' && HEX.test(item.color)) next.color = item.color.toLowerCase();
      if (typeof item.image === 'string' && item.image.trim()) next.image = item.image.trim().slice(0, 2000);
      if (['none', 'fade', 'slide-up', 'slide-left', 'slide-right', 'zoom'].includes(String(item.animation))) next.animation = item.animation as GeneratedAppearanceAnimation;
      if (['ease', 'ease-in', 'ease-out', 'ease-in-out'].includes(String(item.easing))) next.easing = item.easing as GeneratedAppearanceEasing;
      if (['fast', 'normal', 'slow'].includes(String(item.speed))) next.speed = item.speed as GeneratedAppearanceSpeed;
      return Object.keys(next).length ? [[key, next]] : [];
    }));
  };
  const homepage = cleanGroup(source.homepage, ['hero', 'about', 'services', 'gallery', 'why_choose', 'opening_hours', 'faq', 'cta', 'contact', 'location']);
  const inner = cleanGroup(source.inner_page, ['hero', 'body']);
  return { ...(Object.keys(homepage).length ? { homepage } : {}), ...(Object.keys(inner).length ? { inner_page: inner } : {}) };
}

export function appearanceFor(website: GeneratedWebsite, page: string) {
  const appearance = normalizeAppearance(website.website.appearance);
  return page === 'home' ? appearance.homepage || {} : appearance.inner_page || {};
}
