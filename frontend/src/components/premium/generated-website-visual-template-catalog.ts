import type { GeneratedSemanticSection } from './generated-section-design-registry';
import type { CanonicalGeneratedWebsiteTemplateId } from './generated-website-template-ids';

export type GeneratedWebsiteVisualTemplateId = CanonicalGeneratedWebsiteTemplateId;

export type GeneratedWebsiteVisualTemplateCatalogEntry = {
  id: GeneratedWebsiteVisualTemplateId;
  name: string;
  description: string;
  categories: readonly string[];
  occupationTags: readonly string[];
  keywords: readonly string[];
  styleTags: readonly string[];
  supportedSections: readonly GeneratedSemanticSection[];
  previewImage?: string;
  generic?: boolean;
};

const ALL_SECTIONS: readonly GeneratedSemanticSection[] = [
  'header', 'hero', 'about', 'services', 'cta', 'gallery', 'why_choose_us',
  'opening_hours', 'faq', 'contact', 'location', 'footer',
];

// This catalog is deliberately renderer-free so it can be queried and tested
// from ordinary TypeScript without loading React/TSX presentation modules.
export const GENERATED_WEBSITE_VISUAL_TEMPLATE_CATALOG: readonly GeneratedWebsiteVisualTemplateCatalogEntry[] = [
  {
    id: 'classic-business',
    name: 'Classic Business',
    description: 'The established ListAcrossEU generated Website presentation, including its existing Classic Business and Service Pro rendering.',
    categories: [],
    occupationTags: [],
    keywords: [],
    styleTags: ['balanced', 'local-business', 'general-purpose'],
    supportedSections: ALL_SECTIONS,
    previewImage: '/template-previews/classic-business/variant-1.jpg',
    generic: true,
  },
  {
    id: 'service-pro',
    name: 'Service Pro',
    description: 'The established structured professional-services presentation.',
    categories: [],
    occupationTags: [],
    keywords: [],
    styleTags: ['structured', 'professional', 'services'],
    supportedSections: ALL_SECTIONS,
  },
  {
    id: 'restaurant-editorial',
    name: 'Restaurant Editorial',
    description: 'An elegant, image-led editorial composition for food and hospitality businesses.',
    categories: ['restaurant', 'cafe', 'food'],
    occupationTags: ['restaurant', 'cafe', 'bakery', 'pastry-shop'],
    keywords: ['restaurant', 'cafe', 'coffee', 'food', 'menu', 'bakery', 'pastry', 'bistro'],
    styleTags: ['editorial', 'elegant', 'image-led', 'minimal'],
    supportedSections: ALL_SECTIONS,
  },
  {
    id: 'restaurant-modern',
    name: 'Restaurant Modern',
    description: 'A contemporary, image-forward restaurant presentation with a clear menu and reservation rhythm.',
    categories: ['restaurant', 'cafe', 'food'],
    occupationTags: ['restaurant', 'cafe', 'bakery', 'pastry-shop'],
    keywords: ['restaurant', 'cafe', 'coffee', 'food', 'menu', 'bakery', 'pastry', 'bistro'],
    styleTags: ['contemporary', 'image-led', 'menu-focused'],
    supportedSections: ALL_SECTIONS,
    previewImage: '/template-previews/restaurant-modern/home.png',
  },
  {
    id: 'restaurant-bistro',
    name: 'Restaurant Bistro',
    description: 'A warm, approachable bistro layout that puts food, opening hours, and contact details first.',
    categories: ['restaurant', 'cafe', 'food'],
    occupationTags: ['restaurant', 'cafe', 'bakery', 'pastry-shop'],
    keywords: ['restaurant', 'cafe', 'coffee', 'food', 'menu', 'bakery', 'pastry', 'bistro'],
    styleTags: ['warm', 'hospitality', 'menu-led'],
    supportedSections: ALL_SECTIONS,
    previewImage: '/template-previews/restaurant-bistro/home.png',
  },
  {
    id: 'restaurant-fine-dining',
    name: 'Restaurant Fine Dining',
    description: 'A refined, image-led restaurant presentation for premium dining and reservations.',
    categories: ['restaurant', 'cafe', 'food'],
    occupationTags: ['restaurant', 'cafe', 'bakery', 'pastry-shop'],
    keywords: ['restaurant', 'cafe', 'coffee', 'food', 'menu', 'bakery', 'pastry', 'bistro', 'fine-dining', 'reservation'],
    styleTags: ['refined', 'premium', 'image-led'],
    supportedSections: ALL_SECTIONS,
    previewImage: '/template-previews/restaurant-fine-dining/home.png',
  },
  {
    id: 'astrology-cosmic',
    name: 'Cosmic Astrology',
    description: 'A celestial, dark editorial composition for astrologers, tarot readers, and grounded spiritual-practice businesses.',
    categories: ['astrology', 'spiritual-services', 'health-wellness'],
    occupationTags: ['astrology', 'astrologer', 'horoscope', 'zodiac', 'psychic', 'spiritual', 'tarot'],
    keywords: ['astrology', 'astrologer', 'horoscope', 'zodiac', 'psychic', 'spiritual', 'tarot', 'birth-chart', 'esoteric', 'cosmic'],
    styleTags: ['cosmic', 'celestial', 'mystical', 'dark', 'editorial'],
    supportedSections: ALL_SECTIONS,
  },
];

export type GeneratedWebsiteTemplateMatchQuery = { occupation?: string; category?: string; tag?: string };
export type GeneratedWebsiteTemplateRecommendationQuery = {
  occupations?: readonly string[];
  keywords?: readonly string[];
  categories?: readonly string[];
};
export type GeneratedWebsiteTemplateMatchReason = 'occupation' | 'keyword' | 'category' | 'generic';
export type GeneratedWebsiteTemplateRecommendation<T extends GeneratedWebsiteVisualTemplateCatalogEntry = GeneratedWebsiteVisualTemplateCatalogEntry> = {
  template: T;
  reason: GeneratedWebsiteTemplateMatchReason;
  matchedValue?: string;
};

function normalize(value?: string) {
  return String(value || '').trim().toLowerCase();
}

/**
 * Deterministic starter ranking for future template recommendations: exact
 * occupation, keyword/alias, category, then generic compatibility.
 */
export function findMatchingGeneratedWebsiteVisualTemplates<T extends GeneratedWebsiteVisualTemplateCatalogEntry>(templates: readonly T[], query: GeneratedWebsiteTemplateMatchQuery = {}): T[] {
  const occupation = normalize(query.occupation || query.tag);
  const category = normalize(query.category || query.tag);
  const keyword = normalize(query.tag || query.occupation || query.category);
  return templates.map((template, index) => {
    const occupationMatch = Boolean(occupation) && template.occupationTags.includes(occupation);
    const keywordMatch = Boolean(keyword) && template.keywords.includes(keyword);
    const categoryMatch = Boolean(category) && template.categories.includes(category);
    const score = occupationMatch ? 400 : keywordMatch ? 300 : categoryMatch ? 200 : template.generic ? 1 : 0;
    return { template, score, index };
  }).filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map(({ template }) => template);
}

/**
 * Multi-signal recommendation ranking used by the private template picker.
 * It deliberately does not know about individual renderers or public Category
 * records: callers provide already-normalized occupation/category/alias data.
 */
export function rankGeneratedWebsiteVisualTemplates<T extends GeneratedWebsiteVisualTemplateCatalogEntry>(templates: readonly T[], query: GeneratedWebsiteTemplateRecommendationQuery = {}): GeneratedWebsiteTemplateRecommendation<T>[] {
  const occupations = new Set((query.occupations || []).map(normalize).filter(Boolean));
  const keywords = new Set((query.keywords || []).map(normalize).filter(Boolean));
  const categories = new Set((query.categories || []).map(normalize).filter(Boolean));

  const scored = templates.map((template, index) => {
    const occupation = template.occupationTags.find((value) => occupations.has(normalize(value)));
    const keyword = template.keywords.find((value) => keywords.has(normalize(value)));
    const category = template.categories.find((value) => categories.has(normalize(value)));
    const reason: GeneratedWebsiteTemplateMatchReason | null = occupation ? 'occupation' : keyword ? 'keyword' : category ? 'category' : template.generic ? 'generic' : null;
    const score = reason === 'occupation' ? 400 : reason === 'keyword' ? 300 : reason === 'category' ? 200 : reason === 'generic' ? 1 : 0;
    const matchedValue = occupation || keyword || category;
    return { template, reason, score, matchedValue, index };
  });
  return scored.filter((entry): entry is { template: T; reason: GeneratedWebsiteTemplateMatchReason; score: number; matchedValue: string | undefined; index: number } => entry.reason !== null)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map(({ template, reason, matchedValue }) => ({ template, reason, matchedValue }));
}
