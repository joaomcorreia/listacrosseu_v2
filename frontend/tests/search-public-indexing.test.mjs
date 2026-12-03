import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const searchPage = readFileSync('src/app/[lang]/search/page.tsx', 'utf8');
const claimSearchPage = readFileSync('src/app/[lang]/search-for-your-business/page.tsx', 'utf8');
const searchSeoSource = readFileSync('src/lib/search-seo.ts', 'utf8');
const languagesSource = readFileSync('src/lib/lang.ts', 'utf8');
const sitemapSource = readFileSync('src/app/sitemap-priority.xml/route.ts', 'utf8');
const publicEnvSource = readFileSync('src/lib/env.public.ts', 'utf8');
const adminLayout = readFileSync('src/app/[lang]/admin/layout.tsx', 'utf8');
const categoryMetadata = readFileSync('src/app/[lang]/categories/[slug]/page.tsx', 'utf8');
const privatePreview = readFileSync('src/app/[lang]/dashboard/website/[businessId]/[view]/page.tsx', 'utf8');

function loadSearchSeo() {
  const compiled = ts.transpileModule(searchSeoSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const moduleObject = { exports: {} };
  new Function('module', 'exports', 'require', compiled)(moduleObject, moduleObject.exports, () => ({ normalizeLang: (lang) => lang || 'en' }));
  return moduleObject.exports;
}

function loadLocalizedRoutes() {
  const source = readFileSync('src/lib/localized-routes.ts', 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const moduleObject = { exports: {} };
  new Function('module', 'exports', 'require', compiled)(moduleObject, moduleObject.exports, () => ({ normalizeLang: (lang) => lang || 'en' }));
  return moduleObject.exports;
}

test('clean search landing pages are eligible while every query variant stays noindex', () => {
  const { hasSearchQueryParams } = loadSearchSeo();
  assert.equal(hasSearchQueryParams({}), false);
  assert.equal(hasSearchQueryParams({ q: '' }), true);
  assert.equal(hasSearchQueryParams({ q: 'cafe', country: 'be', category: ['food', 'coffee'] }), true);
  assert.match(searchPage, /noindex: hasSearchQueryParams\(query\)/);
  assert.match(claimSearchPage, /noindex: hasSearchQueryParams\(query\)/);
});

test('both permanent landing pages publish localized canonical and hreflang URLs', () => {
  const languages = [...languagesSource.match(/SUPPORTED_LANGS = \[([^\]]+)\]/)[1].matchAll(/"([a-z]{2})"/g)].map((match) => match[1]);
  const { localizedPath } = loadLocalizedRoutes();
  assert.equal(languages.length, 6);
  assert.match(searchPage, /canonical: localizedPath\(normalizeLang\(lang\), "search"\)/);
  assert.match(claimSearchPage, /hreflangPaths: Object\.fromEntries\(SUPPORTED_LANGS\.map/);
  assert.match(searchSeoSource, /en: \{ title:/);
  assert.match(claimSearchPage, /fr: "Recherchez votre entreprise"/);
  const searchPaths = languages.map((language) => localizedPath(language, 'search'));
  const claimPaths = languages.map((language) => `/${language}/search-for-your-business`);
  assert.equal(new Set([...searchPaths, ...claimPaths]).size, 12);
  assert.ok([...searchPaths, ...claimPaths].every((path) => !path.includes('?') && !path.endsWith('/')));
});

test('priority sitemap includes only the clean canonical landing paths in all supported locales', () => {
  assert.match(sitemapSource, /const SEARCH_LANDING_PATHS = SUPPORTED_LANGS\.flatMap/);
  assert.match(sitemapSource, /localizedPath\(lang, "search"\)/);
  assert.match(sitemapSource, /`\/\$\{lang\}\/search-for-your-business`/);
  assert.match(sitemapSource, /\.\.\.SEARCH_LANDING_PATHS/);
  assert.doesNotMatch(sitemapSource.match(/const SEARCH_LANDING_PATHS[\s\S]*?\n\]\);/)?.[0] || '', /searchParams|\?q=/);
});

test('production cannot inherit the development indexing lock and restricted pages retain noindex', () => {
  assert.match(publicEnvSource, /process\.env\.NODE_ENV !== "production" \|\| configuredPublicHost === "staging\.listacross\.eu"/);
  assert.match(adminLayout, /robots: \{ index: false, follow: false \}/);
  assert.match(privatePreview, /robots:\s*\{index:false,follow:false\}/);
  assert.match(categoryMetadata, /indexingMode === "noindex" \|\| \(indexingMode === "auto" && !\(hub\?\.business_count/);
});
