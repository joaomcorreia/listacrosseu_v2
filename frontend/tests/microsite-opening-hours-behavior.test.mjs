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
  const resolved = existsSync(filename) ? filename : ['.ts', '.tsx', '.js'].map((extension) => `${filename}${extension}`).find(existsSync);
  if (!resolved) throw new Error(`Unable to resolve ${filename}`);
  const compiled = { exports: {} };
  const source = ts.transpileModule(readFileSync(resolved, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const mockedRequire = (name) => {
    if (name === 'react/jsx-runtime') return native(name);
    if (name === '@/lib/localizedWeekday') return { localizedWeekday: (day) => day };
    if (name === './MicroSiteLanguageSelector' || name === './MicroSiteFlag') return { __esModule: true, default: () => null };
    if (name === './MicroSiteFrame') return { __esModule: true, default: ({ sections, children }) => React.createElement(React.Fragment, null, React.createElement('nav', { 'data-section-nav': true }, sections.map((section) => React.createElement('a', { key: section.key, href: `#${section.key}` }, section.label))), children) };
    if (name === '@/components/UserSuppliedLink') return { __esModule: true, default: ({ href, children, ...props }) => React.createElement('a', { href, ...props }, children) };
    if (name === 'lucide-react') return Object.fromEntries(['ChevronLeft', 'ChevronRight', 'Mail', 'MapPin', 'MessageCircle', 'Phone'].map((icon) => [icon, () => null]));
    if (name === '@/lib/micrositeAppearance') return { resolvePublishedMicrositeAppearance: () => ({}) };
    if (name === '@/lib/env.public') return { withPublicApiUrl: (path) => path };
    if (name === '@/lib/microsite-map-consent') return { hasGoogleMapsEmbedConsent: () => false, grantGoogleMapsEmbedConsent: () => {} };
    if (name === '@/i18n/translations') return { getMicroSiteUiCopy: () => ({ business: 'Business', about: 'About', whatWeDo: 'What We Do', whyChoose: 'Why Choose Us', products: 'Products', services: 'Services', photos: 'Photos', videos: 'Videos', hours: 'Opening hours', faq: 'FAQ', contact: 'Contact', utilityContact: 'Contact', navigation: 'Sections', utilityNavigation: 'Quick links', mainNavigation: 'Main navigation' }) };
    if (name.startsWith('@/')) return load(resolve('src', name.slice(2)));
    if (name.startsWith('.')) return load(resolve(dirname(resolved), name));
    return native(name);
  };
  vm.runInThisContext(`(function(require,module,exports){${source}\n})`)(mockedRequire, compiled, compiled.exports);
  return compiled.exports;
}

const hours = load(resolve('src/lib/micrositeOpeningHours.ts'));
const MicroSite = load(resolve('src/components/business/SinglePageClaimedMicroSite.tsx')).default;
const openingEditorModule = load(resolve('src/components/dashboard/OpeningHoursEditor.tsx'));
const OpeningHoursEditor = openingEditorModule.default;

test('opening status uses business-local time, split shifts, overnight periods and explicit missing days', () => {
  const schedule = [
    { day: 'Monday', hours: '09:00–12:00; 13:00–17:00' },
    { day: 'Sunday', hours: 'Closed' },
  ];
  assert.equal(hours.resolveMicroSiteOpeningStatus(schedule, 'Europe/Brussels', new Date('2026-12-07T08:30:00Z')), 'open');
  assert.equal(hours.resolveMicroSiteOpeningStatus(schedule, 'Europe/Brussels', new Date('2026-12-07T11:30:00Z')), 'closed');
  assert.equal(hours.resolveMicroSiteOpeningStatus(schedule, 'Europe/Brussels', new Date('2026-12-07T18:00:00Z')), 'closed');
  assert.equal(hours.resolveMicroSiteOpeningStatus([{ day: 'Monday', hours: '9:00 AM - 5:00 PM' }], 'Europe/Brussels', new Date('2026-12-07T10:00:00Z')), 'open');
  assert.equal(hours.resolveMicroSiteOpeningStatus([{ day: 'Monday', hours: '22:00–02:00' }], 'Europe/Brussels', new Date('2026-12-07T23:30:00Z')), 'open');
  assert.equal(hours.resolveMicroSiteOpeningStatus([{ day: 'Monday', hours: '22:00–02:00' }], 'Europe/Brussels', new Date('2026-12-08T00:30:00Z')), 'open');
  assert.equal(hours.resolveMicroSiteOpeningStatus([{ day: 'Monday', hours: 'Closed' }], 'Europe/Brussels', new Date('2026-12-07T08:30:00Z')), 'closed');
  assert.equal(hours.resolveMicroSiteOpeningStatus([], 'Europe/Brussels', new Date('2026-12-07T08:30:00Z')), 'missing');
  assert.equal(hours.resolveMicroSiteOpeningStatus(schedule, '', new Date('2026-12-07T08:30:00Z')), 'unknown');
  assert.equal(hours.resolveMicroSiteOpeningStatus(schedule, 'Not/A_Timezone', new Date('2026-12-07T08:30:00Z')), 'unknown');
});

test('closed and 24-hour schedule labels are localized in all supported languages', () => {
  const expected = { en: ['Closed', 'Open 24 hours'], pt: ['Fechado', 'Aberto 24 horas'], nl: ['Gesloten', '24 uur geopend'], fr: ['Fermé', 'Ouvert 24 heures'], de: ['Geschlossen', '24 Stunden geöffnet'], es: ['Cerrado', 'Abierto 24 horas'] };
  for (const [locale, labels] of Object.entries(expected)) {
    assert.equal(hours.localizeMicroSiteHours('Closed', locale), labels[0]);
    assert.equal(hours.localizeMicroSiteHours('Open 24 hours', locale), labels[1]);
  }
});

test('opening status recognizes translated closed and 24-hour schedules in all supported languages', () => {
  const closed = ['Closed', 'Fechado', 'Gesloten', 'Fermé', 'Geschlossen', 'Cerrado'];
  const allDay = ['Open 24 hours', 'Aberto 24 horas', '24 uur geopend', 'Ouvert 24 heures', '24 Stunden geöffnet', 'Abierto 24 horas'];
  const mondayAtNoon = new Date('2026-11-30T12:00:00Z');
  for (const value of closed) {
    assert.equal(hours.resolveMicroSiteOpeningStatus([{ day: 'Monday', hours: value }], 'Europe/Brussels', mondayAtNoon), 'closed', value);
  }
  for (const value of allDay) {
    assert.equal(hours.resolveMicroSiteOpeningStatus([{ day: 'Monday', hours: value }], 'Europe/Brussels', mondayAtNoon), 'open', value);
  }
});

test('daily presets keep split shifts, closed days, unset days and overnight data explicit', () => {
  const rows = openingEditorModule.mergeCanonicalOpeningHours([
    { day: 'Monday', hours: '09:00–12:00; 13:00–17:00' },
    { day: 'Legacy holiday', hours: 'By appointment' },
  ], {
    Monday: { mode: 'open', periods: [{ open: '09:00', close: '12:00' }, { open: '13:00', close: '17:00' }] },
    Tuesday: { mode: 'closed', periods: [] },
    Wednesday: { mode: 'all-day', periods: [] },
    Thursday: { mode: 'open', periods: [{ open: '22:00', close: '02:00' }] },
    Friday: { mode: 'not-set', periods: [{ open: '', close: '' }] },
  }, ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
  assert.deepEqual(rows.slice(0, 4), [
    { day: 'Monday', hours: '09:00–12:00; 13:00–17:00' },
    { day: 'Tuesday', hours: 'Closed' },
    { day: 'Wednesday', hours: 'Open 24 hours' },
    { day: 'Thursday', hours: '22:00–02:00' },
  ]);
  assert.deepEqual(rows.at(-1), { day: 'Legacy holiday', hours: 'By appointment' });
  assert.equal(rows.some((row) => row.day === 'Friday'), false, 'not set remains distinct from explicit Closed');
});

test('empty optional sections stay out of public navigation but remain in the owner preview', () => {
  const listing = { name: 'Schedule fixture', section_enabled: { hours: true, faq: true }, opening_hours: [], faq_items: [] };
  const publicMarkup = renderToStaticMarkup(React.createElement(MicroSite, { listing, lang: 'en' }));
  const ownerMarkup = renderToStaticMarkup(React.createElement(MicroSite, { listing, lang: 'en', editorPreview: true, initialSection: 'hours' }));
  assert.doesNotMatch(publicMarkup, /href="#hours"|href="#faq"/);
  assert.match(ownerMarkup, /href="#hours"/);
  assert.match(ownerMarkup, /href="#faq"/);
  const explicitlyDisabled = renderToStaticMarkup(React.createElement(MicroSite, {
    listing: { name: 'Disabled fixture', opening_hours: [{ day: 'Monday', hours: '09:00–17:00' }], faq_items: [{ question: 'Where?', answer: 'Here.' }], section_enabled: { hours: false, faq: true } },
    lang: 'en',
  }));
  assert.doesNotMatch(explicitlyDisabled, /href="#hours"/);
  assert.match(explicitlyDisabled, /href="#faq"/);
});

test('owner hours controls fit desktop, tablet and mobile and expose the requested schedule modes', async (t) => {
  const markup = renderToStaticMarkup(React.createElement(OpeningHoursEditor, { value: [{ day: 'Monday', hours: '09:00–12:00; 13:00–17:00' }, { day: 'Tuesday', hours: 'Closed' }], timezone: 'Europe/Brussels', lang: 'en', onChange: () => {}, onTimezoneChange: () => {} }));
  assert.match(markup, /value="open"/);
  assert.match(markup, /value="closed"/);
  assert.match(markup, /value="all-day"/);
  assert.match(markup, /Set Open 24\/7/);
  assert.match(markup, /Europe\/Brussels/);

  let browser;
  const chromePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  try { browser = await chromium.launch({ headless: true, executablePath: existsSync(chromePath) ? chromePath : undefined }); }
  catch { t.skip('A local Chromium or Chrome executable is unavailable'); return; }
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const sourceCss = readFileSync(resolve('src/app/globals.css'), 'utf8');
    const css = (await postcss([tailwind()]).process(sourceCss, { from: resolve('src/app/globals.css') })).css;
    await page.setContent(`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}body{font-family:Arial,sans-serif;margin:0;padding:16px}*{box-sizing:border-box}</style></head><body><div>${markup}</div></body></html>`);
    for (const viewport of [{ name: 'desktop', width: 1440 }, { name: 'tablet', width: 768 }, { name: 'mobile', width: 390 }]) {
      await page.setViewportSize({ width: viewport.width, height: 1000 });
      const widths = await page.evaluate(() => ({ document: document.documentElement.scrollWidth, viewport: innerWidth, editor: document.querySelector('[data-testid="microsite-opening-hours-editor"]').scrollWidth }));
      assert.equal(widths.document, viewport.width, `${viewport.name} should not overflow horizontally`);
      assert.ok(widths.editor <= viewport.width, `${viewport.name} editor should fit`);
    }
  } finally { await browser.close(); }
});
