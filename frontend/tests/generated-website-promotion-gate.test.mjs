import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const marketingSource = readFileSync('src/lib/generated-website-marketing.ts', 'utf8');
const directoryPage = readFileSync('src/components/ManagedDirectoryPageClient.tsx', 'utf8');
const generatedPage = readFileSync('src/app/[lang]/generated-business-website/page.tsx', 'utf8');
const pricingPage = readFileSync('src/app/[lang]/pricing/page.tsx', 'utf8');
const listingLandingPage = readFileSync('src/app/[lang]/[slug]/page.tsx', 'utf8');
const prioritySitemap = readFileSync('src/app/sitemap-priority.xml/route.ts', 'utf8');

function loadMarketingHelpers() {
  const compiled = ts.transpileModule(marketingSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const moduleObject = { exports: {} };
  new Function('module', 'exports', compiled)(moduleObject, moduleObject.exports);
  return moduleObject.exports;
}

test('disabled commercial flag removes generated website promotions without removing directory or MicroSite URLs', () => {
  const { isGeneratedWebsiteMarketingPath, hideGeneratedWebsiteMarketingFromSitemap } = loadMarketingHelpers();
  const sitemap = `<urlset><url><loc>https://listacross.eu/en/pricing</loc></url><url><loc>https://listacross.eu/en/get-your-business-online-free</loc></url><url><loc>https://listacross.eu/en/brussels/</loc></url><url><loc>https://listacross.eu/en/businesses/acme/</loc></url></urlset>`;
  const filtered = hideGeneratedWebsiteMarketingFromSitemap(sitemap);

  assert.equal(isGeneratedWebsiteMarketingPath('/en/generated-business-website'), true);
  assert.equal(isGeneratedWebsiteMarketingPath('/en/pricing/'), true);
  assert.equal(isGeneratedWebsiteMarketingPath('/en/free-business-listing-brussels'), false);
  assert.equal(isGeneratedWebsiteMarketingPath('/en/businesses/acme'), false);
  assert.doesNotMatch(filtered, /\/pricing|\/get-your-business-online-free/);
  assert.match(filtered, /\/brussels\//);
  assert.match(filtered, /\/businesses\/acme\//);
});

test('generated website marketing routes, shared CTAs, pricing and sitemaps follow the existing commercial flag', () => {
  assert.match(generatedPage, /!GENERATED_WEBSITES_ENABLED[\s\S]*notFound\(\)/);
  assert.match(pricingPage, /!GENERATED_WEBSITES_ENABLED[\s\S]*notFound\(\)/);
  assert.match(listingLandingPage, /GENERATED_WEBSITE_MARKETING_SLUGS/);
  assert.match(directoryPage, /isGeneratedWebsiteCta\([\s\S]*GENERATED_WEBSITES_ENABLED/);
  assert.match(directoryPage, /\.filter\(\(link\) => GENERATED_WEBSITES_ENABLED \|\| !isGeneratedWebsiteCta/);
  assert.match(directoryPage, /\{GENERATED_WEBSITES_ENABLED && <section className="py-10">/);
  assert.match(prioritySitemap, /GENERATED_WEBSITES_ENABLED/);
});

