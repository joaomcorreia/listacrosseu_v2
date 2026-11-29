/** Presentation grouping for the existing translation API fields. This layer
 * does not own or persist translations; mutations still use the source field key. */
export type TranslationContentType = 'microsite' | 'generated_website';

export type TranslationFieldRecord = {
  key: string;
  source: string;
  value: string;
  status: string;
  retryable?: boolean;
};

export type GroupedTranslationField<T extends TranslationFieldRecord = TranslationFieldRecord> = T & {
  contentType: TranslationContentType;
  pageId: string;
  sectionId: string;
  fieldId: string;
  language: string;
};

export type TranslationSectionGroup<T extends TranslationFieldRecord = TranslationFieldRecord> = {
  id: string;
  label: string;
  fields: GroupedTranslationField<T>[];
  children?: TranslationSectionGroup<T>[];
};

export type TranslationPageGroup<T extends TranslationFieldRecord = TranslationFieldRecord> = {
  contentType: TranslationContentType;
  pageId: string;
  label: string;
  language: string;
  sections: TranslationSectionGroup<T>[];
};

export const MICROSITE_SECTION_ORDER = [
  'business_information', 'about', 'services_products', 'gallery', 'videos', 'why_choose_us',
  'opening_hours', 'faq', 'location_contact', 'other_content',
] as const;

export type MicrositeSectionId = typeof MICROSITE_SECTION_ORDER[number];

const sourceSection: Record<string, MicrositeSectionId> = {
  business: 'business_information',
  about: 'about',
  services: 'services_products',
  website_offerings: 'services_products',
  videos: 'videos',
  highlights: 'why_choose_us',
  faq: 'faq',
};

export function micrositeSectionForField(key: string): MicrositeSectionId {
  try {
    const parts: unknown = JSON.parse(key);
    if (Array.isArray(parts) && typeof parts[0] === 'string') return sourceSection[parts[0]] || 'other_content';
  } catch { /* Unknown legacy keys stay available under Other Content. */ }
  return 'other_content';
}

export function groupMicrositeTranslationFields<T extends TranslationFieldRecord>(
  fields: T[], language: string, labels: Record<MicrositeSectionId, string> & { microsite?: string },
): TranslationPageGroup<T> {
  const bySection = new Map<MicrositeSectionId, GroupedTranslationField<T>[]>();
  for (const field of fields) {
    const sectionId = micrositeSectionForField(field.key);
    const grouped: GroupedTranslationField<T> = {
      ...field,
      contentType: 'microsite',
      pageId: 'microsite_main',
      sectionId,
      fieldId: field.key,
      language,
    };
    bySection.set(sectionId, [...(bySection.get(sectionId) || []), grouped]);
  }
  return {
    contentType: 'microsite',
    pageId: 'microsite_main',
    label: labels.microsite || 'Microsite',
    language,
    sections: MICROSITE_SECTION_ORDER
      .filter(id => (bySection.get(id)?.length || 0) > 0)
      .map(id => ({ id, label: labels[id], fields: bySection.get(id)! })),
  };
}
