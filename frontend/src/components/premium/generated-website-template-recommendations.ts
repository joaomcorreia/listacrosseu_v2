import type { GeneratedBusinessContent } from './generated-page-schema';

export type GeneratedWebsiteTemplateBusinessContext = {
  category?: string;
  categorySlug?: string;
  businessName?: string;
  businessType?: string;
  services?: GeneratedBusinessContent['services'];
};

export type GeneratedWebsiteTemplateContext = {
  displayLabel: string;
  occupationTags: string[];
  keywordAliases: string[];
  categories: string[];
};

type ContextDefinition = Omit<GeneratedWebsiteTemplateContext, 'categories'> & { categoryKeys: readonly string[] };

// Read-only frontend projection of the taxonomy-alignment audit. Public
// categories stay broad; these are internal matching hints, not new taxonomy.
const CATEGORY_CONTEXTS: readonly ContextDefinition[] = [
  { categoryKeys: ['restaurant', 'african-restaurant', 'asian-restaurants', 'brazilian-restaurant', 'chinese-restaurant', 'french-restaurants', 'greek-restaurant', 'italian-restaurants', 'japanese-restaurant', 'korean-restaurant', 'lebanese-restaurant', 'mediterranean-restaurant', 'mexican-restaurant', 'moroccan-restaurant', 'pizza-restaurants', 'portuguese-restaurant', 'spanish-restaurant', 'thai-restaurant', 'turkish-restaurant', 'vietnamese-restaurant'], displayLabel: 'Restaurant', occupationTags: ['restaurant'], keywordAliases: ['restaurant', 'bistro', 'food'] },
  { categoryKeys: ['cafe', 'caf', 'caf-s-coffee'], displayLabel: 'Caf\u00e9 or coffee shop', occupationTags: ['cafe'], keywordAliases: ['cafe', 'coffee', 'coffee-shop'] },
  { categoryKeys: ['bakery', 'pastry-shops'], displayLabel: 'Bakery or pastry shop', occupationTags: ['bakery', 'pastry-shop'], keywordAliases: ['bakery', 'pastry', 'patisserie'] },
  { categoryKeys: ['bars-pubs'], displayLabel: 'Bar or pub', occupationTags: ['bar-pub'], keywordAliases: ['bar', 'pub'] },
  { categoryKeys: ['catering-service'], displayLabel: 'Catering business', occupationTags: ['catering'], keywordAliases: ['catering', 'caterer'] },
  { categoryKeys: ['auto-repair'], displayLabel: 'Auto repair business', occupationTags: ['mechanic-auto-repair'], keywordAliases: ['mechanic', 'garage', 'auto-repair'] },
  { categoryKeys: ['moving-company'], displayLabel: 'Moving company', occupationTags: ['moving-company'], keywordAliases: ['moving', 'movers', 'relocation'] },
  { categoryKeys: ['construction-company', 'contractor', 'builder'], displayLabel: 'Construction business', occupationTags: ['construction-contractor'], keywordAliases: ['construction', 'contractor', 'builder'] },
  { categoryKeys: ['plumber'], displayLabel: 'Plumber', occupationTags: ['plumber'], keywordAliases: ['plumber', 'plumbing'] },
  { categoryKeys: ['electrician'], displayLabel: 'Electrician', occupationTags: ['electrician'], keywordAliases: ['electrician', 'electrical'] },
  { categoryKeys: ['roofer'], displayLabel: 'Roofer', occupationTags: ['roofer'], keywordAliases: ['roofer', 'roofing'] },
  { categoryKeys: ['carpenter'], displayLabel: 'Carpenter', occupationTags: ['carpenter'], keywordAliases: ['carpenter', 'carpentry'] },
  { categoryKeys: ['locksmith'], displayLabel: 'Locksmith', occupationTags: ['locksmith'], keywordAliases: ['locksmith'] },
  { categoryKeys: ['dentist'], displayLabel: 'Dentist', occupationTags: ['dentist'], keywordAliases: ['dentist', 'dental'] },
  { categoryKeys: ['veterinary'], displayLabel: 'Veterinary practice', occupationTags: ['veterinary'], keywordAliases: ['veterinary', 'vet'] },
  { categoryKeys: ['real-estate-agencies'], displayLabel: 'Real estate agency', occupationTags: ['real-estate-agent'], keywordAliases: ['real-estate', 'realtor', 'estate-agent'] },
  { categoryKeys: ['property-management'], displayLabel: 'Property management business', occupationTags: ['property-management'], keywordAliases: ['property-management'] },
  { categoryKeys: ['business-consultants'], displayLabel: 'Business consultancy', occupationTags: ['business-consultant'], keywordAliases: ['consultant', 'consulting'] },
  { categoryKeys: ['digital-marketing'], displayLabel: 'Digital marketing business', occupationTags: ['digital-marketing'], keywordAliases: ['digital-marketing', 'marketing'] },
  { categoryKeys: ['legal-services'], displayLabel: 'Legal services', occupationTags: ['lawyer-legal-services'], keywordAliases: ['lawyer', 'legal', 'attorney'] },
  { categoryKeys: ['accounting-firms'], displayLabel: 'Accounting firm', occupationTags: ['accountant'], keywordAliases: ['accountant', 'accounting'] },
  { categoryKeys: ['insurance-agencies'], displayLabel: 'Insurance agency', occupationTags: ['insurance'], keywordAliases: ['insurance'] },
  { categoryKeys: ['gym'], displayLabel: 'Gym or fitness business', occupationTags: ['fitness-gym'], keywordAliases: ['gym', 'fitness'] },
  { categoryKeys: ['hair-salon', 'barber'], displayLabel: 'Hair and beauty business', occupationTags: ['hair-salon-barber'], keywordAliases: ['hair-salon', 'barber'] },
  { categoryKeys: ['spas', 'beauty-salon'], displayLabel: 'Spa or beauty business', occupationTags: ['spa-beauty'], keywordAliases: ['spa', 'beauty', 'wellness'] },
  { categoryKeys: ['technology-software', 'technology', 'web-development', 'website-design', 'blockchain-services', 'game-development'], displayLabel: 'Technology business', occupationTags: ['technology-software'], keywordAliases: ['technology', 'software', 'saas'] },
];

const KEYWORD_CONTEXTS: readonly ContextDefinition[] = [
  { categoryKeys: ['astrology', 'spiritual-services'], displayLabel: 'Astrology & spiritual services', occupationTags: ['astrology'], keywordAliases: ['astrology', 'astrologer', 'horoscope', 'zodiac', 'tarot', 'psychic', 'spiritual'] },
  ...CATEGORY_CONTEXTS,
];

function normalize(value?: string) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function textForContext(input: GeneratedWebsiteTemplateBusinessContext) {
  const serviceText = (input.services || []).map((service) => typeof service === 'string' ? service : `${service.name || ''} ${service.description || ''}`).join(' ');
  return `${input.category || ''} ${input.categorySlug || ''} ${input.businessName || ''} ${input.businessType || ''} ${serviceText}`.toLowerCase();
}

function phraseInText(phrase: string, text: string) {
  const normalizedPhrase = normalize(phrase).replace(/-/g, ' ');
  return normalizedPhrase && text.replace(/[^a-z0-9]+/g, ' ').includes(normalizedPhrase);
}

function unique(values: readonly string[]) {
  return Array.from(new Set(values.map(normalize).filter(Boolean)));
}

export function inferGeneratedWebsiteTemplateContext(input: GeneratedWebsiteTemplateBusinessContext): GeneratedWebsiteTemplateContext {
  const categoryValues = unique([input.categorySlug || '', input.category || '']);
  const text = textForContext(input);
  const matched = CATEGORY_CONTEXTS.filter((definition) => definition.categoryKeys.some((key) => categoryValues.includes(normalize(key))));
  const keywordMatched = KEYWORD_CONTEXTS.filter((definition) => definition.keywordAliases.some((alias) => phraseInText(alias, text)));
  const contexts = [...matched, ...keywordMatched];
  const label = contexts[0]?.displayLabel || input.category || input.businessType || 'your business';
  return {
    displayLabel: label,
    occupationTags: unique(contexts.flatMap((definition) => definition.occupationTags)),
    keywordAliases: unique(contexts.flatMap((definition) => definition.keywordAliases)),
    categories: categoryValues,
  };
}
