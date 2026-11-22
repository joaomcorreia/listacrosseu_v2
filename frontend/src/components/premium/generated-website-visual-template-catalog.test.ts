// @ts-expect-error Node's native TypeScript runner requires the source extension.
import { findMatchingGeneratedWebsiteVisualTemplates, GENERATED_WEBSITE_VISUAL_TEMPLATE_CATALOG } from './generated-website-visual-template-catalog.ts';
// @ts-expect-error Node's native TypeScript runner requires the source extension.
import { rankGeneratedWebsiteVisualTemplates } from './generated-website-visual-template-catalog.ts';
// @ts-expect-error Node's native TypeScript runner requires the source extension.
import { inferGeneratedWebsiteTemplateContext } from './generated-website-template-recommendations.ts';

const canonicalIds = GENERATED_WEBSITE_VISUAL_TEMPLATE_CATALOG.map((template) => template.id).join(',');
if (canonicalIds !== 'classic-business,service-pro,restaurant-editorial,restaurant-modern,restaurant-bistro,restaurant-fine-dining,astrology-cosmic') {
  throw new Error(`Only registered canonical templates may be selectable: ${canonicalIds}`);
}

for (const query of [
  { occupation: 'astrology' },
  { occupation: 'astrologer' },
  { tag: 'tarot' },
  { category: 'spiritual-services' },
]) {
  const matches = findMatchingGeneratedWebsiteVisualTemplates(GENERATED_WEBSITE_VISUAL_TEMPLATE_CATALOG, query);
  if (matches[0]?.id !== 'astrology-cosmic') throw new Error(`Cosmic Astrology did not rank first for ${JSON.stringify(query)}`);
  if (!matches.some((template) => template.id === 'classic-business')) throw new Error(`Generic template missing for ${JSON.stringify(query)}`);
}

if (findMatchingGeneratedWebsiteVisualTemplates(GENERATED_WEBSITE_VISUAL_TEMPLATE_CATALOG, { occupation: 'restaurant' })[0]?.id !== 'restaurant-editorial') {
  throw new Error('Restaurant Editorial did not retain its exact occupation priority');
}

const cafeContext = inferGeneratedWebsiteTemplateContext({ category: 'Café', categorySlug: 'cafe', businessName: 'Café Ribeira' });
const cafeRecommendations = rankGeneratedWebsiteVisualTemplates(GENERATED_WEBSITE_VISUAL_TEMPLATE_CATALOG, { occupations: cafeContext.occupationTags, keywords: cafeContext.keywordAliases, categories: cafeContext.categories });
if (cafeRecommendations[0]?.template.id !== 'restaurant-editorial' || cafeRecommendations[1]?.template.id !== 'restaurant-modern' || cafeRecommendations[2]?.template.id !== 'restaurant-bistro' || cafeRecommendations[3]?.template.id !== 'restaurant-fine-dining') {
  throw new Error('CafÃ© context did not rank Restaurant Editorial ahead of the generic renderer');
}
if (cafeRecommendations.some(({ template }) => template.id === 'astrology-cosmic')) {
  throw new Error('CafÃ© context must not expose the unrelated Cosmic Astrology template');
}

const astrologyContext = inferGeneratedWebsiteTemplateContext({ categorySlug: 'astrology' });
const astrologyRecommendations = rankGeneratedWebsiteVisualTemplates(GENERATED_WEBSITE_VISUAL_TEMPLATE_CATALOG, { occupations: astrologyContext.occupationTags, keywords: astrologyContext.keywordAliases, categories: astrologyContext.categories });
if (astrologyRecommendations[0]?.template.id !== 'astrology-cosmic' || !astrologyRecommendations.some(({ template }) => template.id === 'classic-business')) {
  throw new Error('Astrology context did not rank Cosmic Astrology ahead of the generic renderer');
}
if (astrologyRecommendations.some(({ template }) => template.id === 'restaurant-editorial')) {
  throw new Error('Astrology context must not expose the unrelated Restaurant Editorial template');
}

const genericContext = inferGeneratedWebsiteTemplateContext({ category: 'Unrelated trade' });
const genericRecommendations = rankGeneratedWebsiteVisualTemplates(GENERATED_WEBSITE_VISUAL_TEMPLATE_CATALOG, { occupations: genericContext.occupationTags, keywords: genericContext.keywordAliases, categories: genericContext.categories });
if (genericRecommendations.length !== 1 || genericRecommendations[0]?.template.id !== 'classic-business') {
  throw new Error('An unrelated business did not retain Current Generated Website as the generic fallback');
}
