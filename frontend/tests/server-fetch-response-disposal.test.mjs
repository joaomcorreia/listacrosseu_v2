import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const helper = readFileSync(new URL('../src/lib/discard-fetch-response-body.ts', import.meta.url), 'utf8');
const sitemapProxy = readFileSync(new URL('../src/lib/sitemap-proxy.ts', import.meta.url), 'utf8');
const sitemapRoute = readFileSync(new URL('../src/app/sitemap.xml/route.ts', import.meta.url), 'utf8');
const businessSearchRoute = readFileSync(new URL('../src/app/api/listings/search/route.ts', import.meta.url), 'utf8');
const apiClient = readFileSync(new URL('../src/lib/api.ts', import.meta.url), 'utf8');

test('server fetch error paths cancel upstream bodies they do not return', () => {
  assert.match(helper, /await response\.body\.cancel\(\)/);
  assert.match(sitemapProxy, /if \(!response\.ok\) \{\s*await discardFetchResponseBody\(response\)/);
  assert.match(sitemapRoute, /if \(!response\.ok\) \{\s*await discardFetchResponseBody\(response\)/);
  assert.match(businessSearchRoute, /if \(!response\.ok\) \{\s*await discardFetchResponseBody\(response\)/);
  assert.match(apiClient, /if \(!res\.ok\) \{\s*await discardFetchResponseBody\(res\);\s*throw new Error\(`Failed to fetch business detail/);
});
