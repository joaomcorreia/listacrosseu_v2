import registry from '../../../../shared/generated-website-languages.json';

export type Language = keyof typeof registry;
export const LANGUAGE_REGISTRY = registry;
export const WEBSITE_LANGUAGES = Object.keys(registry) as Language[];
export const LANGUAGE_NAMES = Object.fromEntries(WEBSITE_LANGUAGES.map((code) => [code, registry[code].nativeName])) as Record<Language, string>;
export function isWebsiteLanguage(value: unknown): value is Language {
  return typeof value === 'string' && Object.hasOwn(registry, value);
}
export function normalizeWebsiteLanguage(value: unknown): Language | undefined {
  if (typeof value !== 'string') return undefined;
  const parts = value.trim().replaceAll('_', '-').toLowerCase().split('-');
  return parts.every(part => /^[a-z0-9]+$/.test(part)) && isWebsiteLanguage(parts[0]) ? parts[0] : undefined;
}
export function websiteLabels(language: Language) {
  return { ...registry.en.labels, ...registry[normalizeWebsiteLanguage(language) || 'en'].labels };
}
