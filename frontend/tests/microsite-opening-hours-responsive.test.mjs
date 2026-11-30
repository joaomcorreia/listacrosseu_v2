import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import ts from 'typescript';
import vm from 'node:vm';
import React from 'react';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium } from '@playwright/test';

const native = createRequire(import.meta.url);

function load(filename) {
  const resolved = existsSync(filename)
    ? filename
    : ['.ts', '.tsx', '.js'].map((extension) => `${filename}${extension}`).find(existsSync);
  if (!resolved) throw new Error(`Unable to resolve ${filename}`);
  const compiledModule = { exports: {} };
  const source = ts.transpileModule(readFileSync(resolved, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;
  const mockedRequire = (name) => {
    if (name === './MicroSiteLanguageSelector' || name === './MicroSiteFlag') return { __esModule: true, default: () => null };
    if (name === '@/components/UserSuppliedLink') return { __esModule: true, default: ({ href, children, ...props }) => React.createElement('a', { href, ...props }, children) };
    if (name === 'lucide-react') return Object.fromEntries(['ChevronLeft', 'ChevronRight', 'Mail', 'MapPin', 'MessageCircle', 'Phone'].map((icon) => [icon, () => null]));
    if (name === '@/lib/micrositeAppearance') return { resolvePublishedMicrositeAppearance: () => ({}) };
    if (name === '@/lib/env.public') return { withPublicApiUrl: (path) => path };
    if (name === '@/lib/microsite-map-consent') return { hasGoogleMapsEmbedConsent: () => false, grantGoogleMapsEmbedConsent: () => {} };
    if (name === '@/lib/lang') return { SUPPORTED_LANGS: ['en', 'pt', 'nl', 'fr', 'de', 'es'] };
    if (name === 'react/jsx-runtime') return native(name);
    if (name.startsWith('@/')) return load(resolve('src', name.slice(2)));
    if (name.startsWith('.')) return load(resolve(dirname(resolved), name));
    return native(name);
  };
  vm.runInThisContext(`(function(require,module,exports){${source}\n})`)(mockedRequire, compiledModule, compiledModule.exports);
  return compiledModule.exports;
}

const MicroSite = load(resolve('src/components/business/SinglePageClaimedMicroSite.tsx')).default;

test('long opening-hours fields do not create page overflow at desktop, tablet, or mobile widths', async (t) => {
  const longBusinessText = 'UNBROKEN_OPENING_HOURS_BUSINESS_TEXT_'.repeat(18);
  const markup = renderToStaticMarkup(React.createElement(MicroSite, {
    lang: 'nl',
    editorPreview: true,
    initialSection: 'hours',
    listing: {
      name: 'Responsive fixture',
      website: 'https://example.test',
      section_2_title: 'Long business services text '.repeat(20),
      description_2: 'Services are available by appointment.',
      section_3_title: 'Long business reasons text '.repeat(30),
      description_3: 'Customers value the service.',
      opening_hours: [
        { day: longBusinessText, hours: `9:00 AM - 5:00 PM ${longBusinessText}` },
        { day: 'Monday', hours: '9:00 AM - 5:00 PM' },
      ],
      section_enabled: { hours: true },
    },
  }));
  const sourceCss = readFileSync(resolve('src/app/globals.css'), 'utf8');
  const css = (await postcss([tailwind()]).process(sourceCss, { from: resolve('src/app/globals.css') })).css;
  const systemChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  let browser;
  try {
    browser = await chromium.launch({ headless: true, executablePath: existsSync(systemChrome) ? systemChrome : undefined });
  } catch {
    t.skip('A local Chromium or Chrome executable is unavailable');
    return;
  }
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.setContent(`<!doctype html><html lang="nl"><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body>${markup}</body></html>`);

    for (const viewport of [
      { name: 'desktop', width: 1440, height: 1000 },
      { name: 'tablet', width: 768, height: 1024 },
      { name: 'mobile', width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const dimensions = await page.evaluate(() => {
        const content = document.querySelector('[data-microsite-text-content]');
        const heading = content?.querySelector('h2');
        const hours = content?.querySelector('.grid');
        const card = document.querySelector('[data-microsite-card]');
        return {
          viewport: window.innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          bodyWidth: document.body.scrollWidth,
          contentWidth: content?.clientWidth ?? 0,
          contentScrollWidth: content?.scrollWidth ?? 0,
          cardWidth: card?.clientWidth ?? 0,
          hoursWidth: hours?.clientWidth ?? 0,
          hoursScrollWidth: hours?.scrollWidth ?? 0,
          headingBottom: heading?.getBoundingClientRect().bottom ?? 0,
          hoursTop: hours?.getBoundingClientRect().top ?? 0,
          flexDirection: content ? getComputedStyle(content).flexDirection : '',
          text: document.body.textContent ?? '',
        };
      });
      assert.equal(dimensions.documentWidth, viewport.width, `${viewport.name}: no document horizontal scrollbar`);
      assert.ok(dimensions.bodyWidth <= dimensions.viewport, `${viewport.name}: body fits viewport`);
      assert.ok(dimensions.contentScrollWidth <= dimensions.contentWidth + 1, `${viewport.name}: section content fits its container`);
      assert.ok(dimensions.hoursScrollWidth <= dimensions.hoursWidth + 1, `${viewport.name}: opening-hours grid fits its container`);
      assert.equal(dimensions.flexDirection, 'column', `${viewport.name}: section siblings stack vertically`);
      assert.ok(dimensions.headingBottom <= dimensions.hoursTop, `${viewport.name}: opening-hours heading sits above its rows`);
      assert.match(dimensions.text, /Openingstijden/);
      assert.match(dimensions.text, /Wat we doen/);
      assert.match(dimensions.text, /Waarom voor ons kiezen/);
      assert.match(dimensions.text, /maandag/);
      assert.match(dimensions.text, /09:00 - 17:00/);
      assert.match(dimensions.text, new RegExp(longBusinessText));
    }
  } finally {
    await browser.close();
  }
});
