import type { GeneratedSectionWidth, GeneratedTemplateId, GeneratedTemplateVariant } from './generated-page-schema';
import { resolveGeneratedWebsiteTemplateFamily } from './generated-website-template-ids';

export type GeneratedSemanticSection =
  | 'header' | 'hero' | 'about' | 'services' | 'cta' | 'gallery'
  | 'why_choose_us' | 'opening_hours' | 'faq' | 'contact' | 'location' | 'footer';

export type GeneratedSectionDesign = {
  id: string;
  semanticSection: GeneratedSemanticSection;
  family: string;
  referenceVariant: string;
  rendererKey: string;
  supported: boolean;
  label: string;
  previewReference?: string;
  defaultWidth: GeneratedSectionWidth;
};

const design = (
  semanticSection: GeneratedSemanticSection,
  family: string,
  id: string,
  rendererKey: string,
  label: string,
  previewReference?: string,
  defaultWidth: GeneratedSectionWidth = 'boxed',
): GeneratedSectionDesign => ({
  id,
  semanticSection,
  family,
  referenceVariant: 'variant-1',
  rendererKey,
  supported: true,
  label,
  previewReference,
  defaultWidth,
});

export const GENERATED_SECTION_DESIGNS: readonly GeneratedSectionDesign[] = [
  design('hero', 'classic-business', 'default', 'classic-business.hero', 'Classic Business hero'),
  design('hero', 'classic-business', '2', 'classic-business.hero', 'Classic Business hero 2'),
  design('hero', 'service-pro', 'default', 'service-pro.hero', 'Service Pro hero'),
  design('about', 'classic-business', 'default', 'classic-business.about.1', 'Classic Business about 1', '/template-previews/classic-business/variant-1.jpg'),
  design('about', 'classic-business', '2', 'classic-business.about.2', 'Classic Business about 2', '/template-previews/classic-business/variant-2.jpg', 'full'),
  design('about', 'classic-business', '3', 'classic-business.about.3', 'Classic Business about 3', '/template-previews/classic-business/variant-3.jpg'),
  design('about', 'classic-business', '4', 'classic-business.about.4', 'Classic Business about 4', '/template-previews/classic-business/variant-4.jpg'),
  design('about', 'barber', 'default', 'barber.about', 'Barber about'),
  design('services', 'classic-business', 'default', 'classic-business.services', 'Classic Business services'),
  design('services', 'classic-business', '2', 'classic-business.services', 'Classic Business services 2'),
  design('services', 'barber', 'default', 'barber.services', 'Barber services'),
];

type SectionDesignSelection = Partial<Record<GeneratedSemanticSection, string>>;

const CLASSIC_BUSINESS_DEFAULTS: SectionDesignSelection = {
  hero: 'classic-business/default', about: 'classic-business/default', services: 'classic-business/default',
};

const CLASSIC_BUSINESS_VARIANT_2: SectionDesignSelection = {
  hero: 'classic-business/2', about: 'classic-business/2', services: 'classic-business/2',
};

export const GENERATED_TEMPLATE_SECTION_PRESETS: Readonly<Record<GeneratedTemplateId, Readonly<Record<string, SectionDesignSelection>>>> = {
  'editorial-v1': { 'variant-1': CLASSIC_BUSINESS_DEFAULTS, 'variant-2': CLASSIC_BUSINESS_VARIANT_2 },
  'classic-business': { 'variant-1': CLASSIC_BUSINESS_DEFAULTS, 'variant-2': CLASSIC_BUSINESS_VARIANT_2 },
  'service-pro': { 'variant-1': { hero: 'service-pro/default', about: 'classic-business/default', services: 'classic-business/default' } },
  // These visual templates render through their own registered components.
  // The Classic defaults are retained for shared editor/content helpers.
  'restaurant-editorial': { 'variant-1': CLASSIC_BUSINESS_DEFAULTS, 'variant-2': CLASSIC_BUSINESS_VARIANT_2 },
  'restaurant-modern': { 'variant-1': CLASSIC_BUSINESS_DEFAULTS, 'variant-2': CLASSIC_BUSINESS_VARIANT_2 },
  'restaurant-bistro': { 'variant-1': CLASSIC_BUSINESS_DEFAULTS, 'variant-2': CLASSIC_BUSINESS_VARIANT_2 },
  'restaurant-fine-dining': { 'variant-1': CLASSIC_BUSINESS_DEFAULTS, 'variant-2': CLASSIC_BUSINESS_VARIANT_2 },
  'astrology-cosmic': { 'variant-1': CLASSIC_BUSINESS_DEFAULTS, 'variant-2': CLASSIC_BUSINESS_VARIANT_2 },
  barber: { 'variant-1': CLASSIC_BUSINESS_DEFAULTS, 'variant-2': CLASSIC_BUSINESS_VARIANT_2 },
};

function parseDesignId(value: string): { family: string; id: string } {
  const split = value.lastIndexOf('/');
  return split < 0 ? { family: 'classic-business', id: value } : { family: value.slice(0, split), id: value.slice(split + 1) };
}

export function resolveGeneratedSectionDesign(
  section: GeneratedSemanticSection,
  templateId: GeneratedTemplateId = 'editorial-v1',
  templateVariant: GeneratedTemplateVariant = 'variant-1',
): GeneratedSectionDesign {
  const compatibleTemplateId = resolveGeneratedWebsiteTemplateFamily(templateId) as GeneratedTemplateId;
  const selection = GENERATED_TEMPLATE_SECTION_PRESETS[compatibleTemplateId]?.[templateVariant]?.[section] || 'classic-business/default';
  const requested = parseDesignId(selection);
  return GENERATED_SECTION_DESIGNS.find((item) => item.semanticSection === section && item.family === requested.family && item.id === requested.id)
    || design(section, requested.family, requested.id, `${requested.family}.${section}`, `${requested.family} ${section}`);
}

export function resolveStoredSectionDesign(
  section: GeneratedSemanticSection,
  stored: Partial<Record<GeneratedSemanticSection, string>> | undefined,
  templateId: GeneratedTemplateId,
  templateVariant: GeneratedTemplateVariant,
): GeneratedSectionDesign {
  const value = stored?.[section];
  if (value) {
    const requested = parseDesignId(value);
    const match = GENERATED_SECTION_DESIGNS.find((item) => item.semanticSection === section && item.family === requested.family && item.id === requested.id);
    if (match) return match;
  }
  return resolveGeneratedSectionDesign(section, templateId, templateVariant);
}

export function resolveGeneratedSectionWidth(
  section: GeneratedSemanticSection,
  stored: Partial<Record<GeneratedSemanticSection, GeneratedSectionWidth>> | undefined,
  templateId: GeneratedTemplateId,
  templateVariant: GeneratedTemplateVariant,
  design?: GeneratedSectionDesign,
): GeneratedSectionWidth {
  const override = stored?.[section];
  if (override === 'boxed' || override === 'full') return override;
  return (design || resolveGeneratedSectionDesign(section, templateId, templateVariant)).defaultWidth;
}

export function resolveGeneratedSectionDesigns(templateId: GeneratedTemplateId, templateVariant: GeneratedTemplateVariant): Readonly<SectionDesignSelection> {
  return Object.fromEntries((['header', 'hero', 'about', 'services', 'cta', 'gallery', 'why_choose_us', 'opening_hours', 'faq', 'contact', 'location', 'footer'] as GeneratedSemanticSection[])
    .map((section) => [section, resolveGeneratedSectionDesign(section, templateId, templateVariant).id])) as SectionDesignSelection;
}

export function sectionDesignOptions(section: GeneratedSemanticSection): readonly GeneratedSectionDesign[] {
  return GENERATED_SECTION_DESIGNS.filter((item) => item.semanticSection === section);
}
