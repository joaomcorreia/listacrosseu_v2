// Lightweight native test; run with Node's TypeScript stripping support.
import { BRAND_ALTERNATE_NAMES, CANONICAL_BRAND_NAME, CANONICAL_SITE_URL, generateArticleSchema, generateWebsiteSchema } from './schema';

const schema = generateWebsiteSchema('en');
const graph = schema['@graph'] as Array<Record<string, any>>;
const website = graph.filter((item) => item['@type'] === 'WebSite');
const organizations = graph.filter((item) => item['@type'] === 'Organization');

if (website.length !== 1) throw new Error(`Expected one WebSite entity, got ${website.length}`);
if (organizations.length !== 1) throw new Error(`Expected one Organization entity, got ${organizations.length}`);

const webSite = website[0];
const organization = organizations[0];
for (const entity of [webSite, organization]) {
  if (entity.name !== CANONICAL_BRAND_NAME) throw new Error('Canonical brand name is inconsistent');
  if (entity.url !== CANONICAL_SITE_URL) throw new Error('Canonical site URL is inconsistent');
  if (JSON.stringify(entity.alternateName) !== JSON.stringify([...BRAND_ALTERNATE_NAMES])) {
    throw new Error('Brand alternate names are incomplete or reordered');
  }
}
if (webSite.publisher?.['@id'] !== `${CANONICAL_SITE_URL}#organization`) {
  throw new Error('WebSite publisher does not reference the canonical Organization');
}
if (webSite['@id'] !== `${CANONICAL_SITE_URL}#website` || organization['@id'] !== `${CANONICAL_SITE_URL}#organization`) {
  throw new Error('Schema entity IDs do not use the canonical site URL');
}
const article = generateArticleSchema({ headline: 'Test', url: `${CANONICAL_SITE_URL}en/blog/test` });
if (article.publisher?.['@id'] !== `${CANONICAL_SITE_URL}#organization`) {
  throw new Error('Article publisher does not reference the canonical Organization');
}
