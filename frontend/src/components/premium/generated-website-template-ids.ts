/**
 * Persisted Generated Website template identities.
 *
 * The backend keeps the matching allow-list in Python so neither runtime has
 * to load the other. Keep the focused parity tests in sync when this changes.
 */
export const CANONICAL_GENERATED_WEBSITE_TEMPLATE_IDS = [
  'classic-business',
  'service-pro',
  'restaurant-editorial',
  'restaurant-modern',
  'restaurant-bistro',
  'restaurant-fine-dining',
  'astrology-cosmic',
] as const;

export const LEGACY_GENERATED_WEBSITE_TEMPLATE_IDS = [
  'editorial-v1',
  'barber',
] as const;

export type CanonicalGeneratedWebsiteTemplateId = typeof CANONICAL_GENERATED_WEBSITE_TEMPLATE_IDS[number];
export type LegacyGeneratedWebsiteTemplateId = typeof LEGACY_GENERATED_WEBSITE_TEMPLATE_IDS[number];
export type GeneratedWebsiteTemplateId = CanonicalGeneratedWebsiteTemplateId | LegacyGeneratedWebsiteTemplateId;
export type GeneratedWebsiteTemplateFamily = CanonicalGeneratedWebsiteTemplateId;

export const DEFAULT_GENERATED_WEBSITE_TEMPLATE_ID: CanonicalGeneratedWebsiteTemplateId = 'classic-business';

const KNOWN_TEMPLATE_IDS = new Set<string>([
  ...CANONICAL_GENERATED_WEBSITE_TEMPLATE_IDS,
  ...LEGACY_GENERATED_WEBSITE_TEMPLATE_IDS,
]);

const TEMPLATE_FAMILIES: Readonly<Record<GeneratedWebsiteTemplateId, GeneratedWebsiteTemplateFamily>> = {
  'classic-business': 'classic-business',
  'service-pro': 'service-pro',
  'restaurant-editorial': 'restaurant-editorial',
  'restaurant-modern': 'restaurant-modern',
  'restaurant-bistro': 'restaurant-bistro',
  'restaurant-fine-dining': 'restaurant-fine-dining',
  'astrology-cosmic': 'astrology-cosmic',
  'editorial-v1': 'classic-business',
  barber: 'classic-business',
};

export function isKnownGeneratedWebsiteTemplateId(value?: string): value is GeneratedWebsiteTemplateId {
  return KNOWN_TEMPLATE_IDS.has(String(value || '').trim().toLowerCase());
}

export function resolveGeneratedWebsiteTemplateFamily(value?: string): GeneratedWebsiteTemplateFamily {
  const normalized = String(value || '').trim().toLowerCase() as GeneratedWebsiteTemplateId;
  return TEMPLATE_FAMILIES[normalized] || DEFAULT_GENERATED_WEBSITE_TEMPLATE_ID;
}

export function resolveStoredGeneratedWebsiteTemplateId(value?: string): GeneratedWebsiteTemplateId {
  const normalized = String(value || '').trim().toLowerCase();
  return isKnownGeneratedWebsiteTemplateId(normalized) ? normalized : 'editorial-v1';
}
