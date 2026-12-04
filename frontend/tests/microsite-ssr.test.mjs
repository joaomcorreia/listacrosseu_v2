import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import ts from 'typescript';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const native = createRequire(import.meta.url);

function load(filename) {
  const resolvedFilename = existsSync(filename)
    ? filename
    : ['.ts', '.tsx', '.js'].map((extension) => `${filename}${extension}`).find(existsSync);
  if (!resolvedFilename) throw new Error(`Unable to resolve test module: ${filename}`);
  const compiledModule = { exports: {} };
  const source = ts.transpileModule(readFileSync(resolvedFilename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;
  const mockedRequire = (name) => {
    if (name === './MicroSiteLanguageSelector') return { __esModule: true, default: () => null };
    if (name === './MicroSiteFrame') {
      return {
        __esModule: true,
        default: ({ active, sections, onSelect, pageTitle, children }) => React.createElement(
          'main',
          { 'data-active-section': active },
          React.createElement('nav', { 'aria-label': 'MicroSite sections' }, sections.map((section) => React.createElement(
            'button',
            { key: section.key, type: 'button', 'aria-current': active === section.key ? 'page' : undefined, onClick: () => onSelect(section.key) },
            section.label,
          ))),
          pageTitle,
          children,
        ),
      };
    }
    if (name === '@/lib/spokenLanguages') return { normalizeSpokenLanguages: (value) => value || [], spokenLanguageDetails: () => null, spokenLanguageName: (value) => value };
    if (name === '@/i18n/translations') return { getMicroSiteUiCopy: (lang) => ({ business: 'Business', about: 'About', whatWeDo: 'Services', whyChoose: 'Why Choose Us', products: 'Products', services: 'Services', photos: 'Photos', videos: 'Videos', hours: 'Hours', faq: 'FAQ', contact: 'Contact', utilityContact: 'Contacts', navigation: 'MicroSite sections', mainNavigation: 'Main navigation', utilityNavigation: 'Quick links', languageSwitcher: 'Language', seeMoreVideos: 'See more videos', showLess: 'Show less', previous: 'Previous', next: 'Next', localBusinessServices: 'Local business services', playVideo: 'Play video', businessVideo: 'Business video', mapTitle: lang === 'pt' ? 'Mapa' : 'Map', loadMap: 'Load Google Map', mapConsent: 'Loading this map sends the publicly visible address to Google Maps.', visitBusiness: lang === 'pt' ? 'Visite {name} na ListAcrossEU' : 'Visit {name} on ListAcrossEU', showMap: 'Show map', showQrCode: 'Show QR code', scanQrDestination: ({ en: 'Scan to open this public business MicroSite on ListAcrossEU.', pt: 'Leia para abrir este MicroSite público da empresa na ListAcrossEU.', nl: 'Scan om deze openbare bedrijfsmicrosite op ListAcrossEU te openen.', fr: 'Scannez pour ouvrir ce MicroSite public sur ListAcrossEU.', de: 'Scannen Sie, um dieses öffentliche Unternehmens-MicroSite auf ListAcrossEU zu öffnen.', es: 'Escanea para abrir este MicroSite público en ListAcrossEU.' })[lang] || 'Scan to open this public business MicroSite on ListAcrossEU.', downloadQrPng: 'Download QR code (PNG)', downloadQrSvg: 'Download QR code (SVG)' }), useTranslations: () => ({ language: { options: { en: 'English', pt: 'Portuguese', nl: 'Dutch', fr: 'French', de: 'German', es: 'Spanish' } } }) };
    if (name === './MicroSiteFlag') return { __esModule: true, default: () => null };
    if (name === 'lucide-react') return { ChevronLeft: () => null, ChevronRight: () => null, Mail: () => null, MapPin: () => null, MessageCircle: () => null, Phone: () => null };
    if (name === '@/lib/micrositeAppearance') return { resolvePublishedMicrositeAppearance: () => ({}) };
    if (name === '@/lib/env.public') return { withPublicApiUrl: (path) => path };
    if (name === '@/lib/microsite-map-consent') return { hasGoogleMapsEmbedConsent: () => false, grantGoogleMapsEmbedConsent: () => {} };
    if (name === '@/lib/lang') return { SUPPORTED_LANGS: ['en', 'nl', 'pt', 'fr', 'de', 'es'] };
    if (name === '@/components/LanguageFlag') return { __esModule: true, default: () => null };
    if (name === 'react/jsx-runtime') return native(name);
    if (name.startsWith('@/')) return load(resolve('src', name.slice(2)));
    if (name.startsWith('.')) return load(resolve(dirname(filename), name));
    return native(name);
  };
  vm.runInThisContext(`(function(require,module,exports){${source}\n})`)(mockedRequire, compiledModule, compiledModule.exports);
  return compiledModule.exports;
}

const Component = load(resolve('src/components/business/SinglePageClaimedMicroSite.tsx')).default;
const getActualMicroSiteUiCopy = load(resolve('src/i18n/translations.ts')).getMicroSiteUiCopy;
const openingHours = load(resolve('src/lib/micrositeOpeningHours.ts'));
const LanguageSelector = load(resolve('src/components/business/MicroSiteLanguageSelector.tsx')).default;
const mapConsent = load(resolve('src/lib/microsite-map-consent.ts'));
const ownerSocialCopy = load(resolve('src/components/dashboard/owner-social-copy.ts')).ownerSocialCopy;

const listing = {
  name: 'Published Test Business', canonical_path: '/en/netherlands/amsterdam/published-test-business', address_line1: '1 Test Street', postal_code: '1000 AA', visibility: { address: true, city: true, country: true },
  business_type: 'Published business type',
  description: 'Published about text',
  city: { name: 'Amsterdam', localized_name: 'Amsterdam' },
  country: { name: 'Netherlands', localized_name: 'Netherlands', code: 'NL' },
  section_1_title: 'Published about heading',
  services: [{ name: 'Published service', description: 'Published service details' }],
  section_2_title: 'Published services heading',
  description_3: 'Published why choose text',
  section_3_title: 'Published why choose heading',
  gallery_images: ['https://example.test/published-photo.jpg'],
  opening_hours: [{ day: 'Monday', hours: '09:00–17:00' }],
  faq_items: [{ question: 'Published question?', answer: 'Published answer.' }],
  phone: '+32123456789',
  website: 'https://example.test',
  section_enabled: { business: true, about: true, what_we_do: true, why_choose: true, photos: true, hours: true, faq: true, contact: true },
};

test('initial MicroSite HTML includes each enabled published section once; inactive sections are hidden', () => {
  const html = renderToStaticMarkup(React.createElement(Component, { listing, lang: 'en' }));
  for (const value of ['Published Test Business', 'Published about text', 'Published service details', 'Published why choose text', 'published-photo.jpg', '09:00–17:00', 'Published question?', 'Published answer.', '123456789']) {
    assert.ok(html.includes(value), `server markup should include ${value}`);
  }
  for (const key of ['business', 'about', 'what_we_do', 'why_choose', 'photos', 'hours', 'faq', 'contact']) {
    assert.equal((html.match(new RegExp(`data-microsite-content-section="${key}"`, 'g')) || []).length, 1, `${key} appears once`);
  }
  assert.match(html, /hidden="" aria-hidden="true" data-microsite-content-section="about"/);
  assert.match(html, /data-microsite-content-section="business"(?! hidden)/);
  assert.match(html, /aria-label="MicroSite sections"/);
  assert.match(html, /aria-current="page">Business</);
});

test('opening hours localize recognized weekdays and AM/PM times without using business values as navigation labels', () => {
  const html = renderToStaticMarkup(React.createElement(Component, {
    listing: { ...listing, opening_hours: [{ day: 'Monday', hours: '9:00 AM - 5:00 PM' }] },
    lang: 'nl', editorPreview: true, initialSection: 'hours',
  }));
  assert.match(html, />maandag</);
  assert.match(html, />09:00 - 17:00</);
  assert.match(html, /aria-current="page">Hours<\/button>/);
  assert.match(html, /min-w-0 \[overflow-wrap:anywhere\]/);
});

test('opening-hours localization preserves custom weekday and time content it cannot recognize', () => {
  const html = renderToStaticMarkup(React.createElement(Component, {
    listing: { ...listing, opening_hours: [{ day: 'By appointment only', hours: 'After the event' }] },
    lang: 'nl', editorPreview: true, initialSection: 'hours',
  }));
  assert.match(html, />By appointment only</);
  assert.match(html, />After the event</);
});

test('opening-hours weekday and 12-hour time formatting follows every supported locale', () => {
  const expectedDays = { en: 'Monday', pt: 'segunda-feira', nl: 'maandag', fr: 'lundi', de: 'Montag', es: 'lunes' };
  for (const [language, weekday] of Object.entries(expectedDays)) {
    assert.equal(openingHours.localizeMicroSiteWeekday('Monday', language), weekday);
  }
  assert.equal(openingHours.localizeMicroSiteHours('9:00 AM - 5:00 PM', 'nl'), '09:00 - 17:00');
  assert.equal(openingHours.localizeMicroSiteHours('9:00 AM - 5:00 PM', 'en'), '09:00 AM - 05:00 PM');
  assert.equal(openingHours.localizeMicroSiteHours('12:00 AM - 12:00 PM', 'nl'), '00:00 - 12:00');
});

test('disabled and empty sections are not emitted into the initial markup', () => {
  const html = renderToStaticMarkup(React.createElement(Component, {
    listing: { ...listing, section_enabled: { ...listing.section_enabled, faq: false }, faq_items: [] },
    lang: 'nl',
  }));
  assert.doesNotMatch(html, /data-microsite-content-section="faq"/);
  assert.doesNotMatch(html, /Published question\?/);
  assert.match(html, />Published about heading</);
  assert.match(html, />Published services heading</);
});

test('long custom content headings stay in their sections and do not become navigation labels', () => {
  const longServicesHeading = 'Detailed business services and information '.repeat(8).trim();
  const longWhyChooseHeading = 'Detailed reasons customers choose this business '.repeat(18).trim();
  const html = renderToStaticMarkup(React.createElement(Component, {
    listing: {
      ...listing,
      section_2_title: longServicesHeading,
      section_3_title: longWhyChooseHeading,
      microsite_videos: [{ id: 'intro', youtube_id: 'abcdefghijk', title: 'Introduction' }],
    },
    lang: 'en',
  }));
  assert.match(html, /aria-current="page">Business<\/button>/);
  assert.match(html, new RegExp(longServicesHeading));
  assert.match(html, new RegExp(longWhyChooseHeading));
  assert.match(html, />Services<\/button>/);
  assert.match(html, />Why Choose Us<\/button>/);
  assert.match(html, />Videos</);
  assert.match(html, /data-microsite-content-section="business"/);
});

test('all custom section headings and menu labels stay independent on the MicroSite', () => {
  const ids = ['business', 'about', 'what_we_do', 'products', 'services', 'why_choose', 'photos', 'videos', 'hours', 'faq', 'contact'];
  const sectionTitles = Object.fromEntries(ids.map((id) => [id, `Heading ${id}`]));
  const menuLabels = Object.fromEntries(ids.map((id) => [id, `Menu ${id}`]));
  const navHtml = renderToStaticMarkup(React.createElement(Component, {
    listing: {
      ...listing,
      products: [{ id: 'product-1', name: 'Test product' }],
      microsite_services: [{ id: 'service-1', name: 'Test offering' }],
      microsite_videos: [{ id: 'intro', youtube_id: 'abcdefghijk', title: 'Introduction' }],
      microsite_section_titles: sectionTitles,
      microsite_menu_labels: menuLabels,
    },
    lang: 'en',
    editorPreview: true,
    initialSection: 'business',
  }));
  for (const id of ids) {
    assert.ok(navHtml.includes(`Menu ${id}`), `${id} keeps its independent menu label`);
    const sectionHtml = renderToStaticMarkup(React.createElement(Component, {
      listing: {
        ...listing,
        products: [{ id: 'product-1', name: 'Test product' }],
        microsite_services: [{ id: 'service-1', name: 'Test offering' }],
        microsite_videos: [{ id: 'intro', youtube_id: 'abcdefghijk', title: 'Introduction' }],
        microsite_section_titles: sectionTitles,
        microsite_menu_labels: menuLabels,
      },
      lang: 'en',
      editorPreview: true,
      initialSection: id,
    }));
    assert.ok(sectionHtml.includes(`Heading ${id}`), `${id} keeps its custom section heading`);
  }
});

test('nested Products and Services content inherits What We Do without applying duplicate backgrounds', () => {
  const html = renderToStaticMarkup(React.createElement(Component, {
    listing: {
      ...listing,
      products: [{ id: 'product-1', name: 'Test product' }],
      microsite_services: [{ id: 'service-1', name: 'Test offering' }],
      microsite_section_titles: { products: 'Our products', services: 'Our services' },
    },
    lang: 'en',
    editorPreview: true,
    initialSection: 'what_we_do',
  }));
  assert.match(html, /data-microsite-subsection="products" class="[^"]*bg-transparent/);
  assert.match(html, /data-microsite-subsection="services" class="[^"]*bg-transparent/);
  assert.doesNotMatch(html, /data-microsite-subsection="(?:products|services)"[^>]+style=/);
  assert.match(html, /data-microsite-content-section="what_we_do"/);
});

test('blank gallery values never render empty image sources', () => {
  const html = renderToStaticMarkup(React.createElement(Component, {
    listing: { ...listing, gallery_images: ['', '   ', 'https://example.test/valid-photo.jpg'] },
  }));
  assert.doesNotMatch(html, /<img[^>]+src=""/);
  assert.doesNotMatch(html, /<img[^>]+src="\s+"/);
  assert.match(html, /valid-photo\.jpg/);
});

test('Contact adds a consent-gated map and locally generated QR only on the Contact page', () => {
  const html = renderToStaticMarkup(React.createElement(Component, { listing, lang: 'en', initialSection: 'contact' }));
  assert.match(html, /data-microsite-contact-map/);
  assert.match(html, /Loading this map sends the publicly visible address to Google Maps/);
  assert.match(html, /Load Google Map/);
  assert.doesNotMatch(html, /<iframe[^>]+maps\.google/);
  assert.match(html, /data-microsite-contact-qr/);
  assert.match(html, /Visit Published Test Business on ListAcrossEU/);
  assert.match(html, /Scan to open this public business MicroSite on ListAcrossEU/);
  assert.match(html, /\/api\/microsite\/qr-code\/\?path=%2Fen%2Fnetherlands/);
  assert.doesNotMatch(html, /localhost|staging\.listacross|dashboard|preview/);
  assert.ok(html.indexOf('data-contact-grid="contact"') < html.indexOf('data-microsite-contact-resources'));
});

test('public MicroSites offer the same branded QR PNG and SVG downloads as the displayed QR', () => {
  const html = renderToStaticMarkup(React.createElement(Component, { listing: { ...listing, is_owner_preview: false }, lang: 'en', initialSection: 'contact' }));
  assert.match(html, /src="\/api\/microsite\/qr-code\/\?path=%2Fen%2Fnetherlands/);
  assert.match(html, /href="\/api\/microsite\/qr-code\/\?path=%2Fen%2Fnetherlands%2Famsterdam%2Fpublished-test-business&amp;format=png"/);
  assert.match(html, /href="\/api\/microsite\/qr-code\/\?path=%2Fen%2Fnetherlands%2Famsterdam%2Fpublished-test-business&amp;format=svg"/);
});

test('published social profiles render supported icons and reject unsafe or mismatched hosts', () => {
  const html = renderToStaticMarkup(React.createElement(Component, {
    listing: {
      ...listing,
      social_links: {
        instagram: 'https://www.instagram.com/cathedralsteel',
        facebook: 'https://facebook.com/cathedralsteel',
        youtube: 'https://evil.example/cathedralsteel',
        x: 'javascript:alert(1)',
      },
    },
    lang: 'en',
    initialSection: 'contact',
  }));
  assert.match(html, /aria-label="Social networks"/);
  assert.match(html, /href="https:\/\/www\.instagram\.com\/cathedralsteel"[^>]+aria-label="Instagram"/);
  assert.match(html, /href="https:\/\/facebook\.com\/cathedralsteel"[^>]+aria-label="Facebook"/);
  assert.doesNotMatch(html, /evil\.example|javascript:|aria-label="YouTube"|aria-label="X \/ Twitter"/);
});

test('owner social editor instructions and save labels are localized in all supported languages', () => {
  const expected = { en: 'Social Networks', pt: 'Redes sociais', nl: 'Sociale netwerken', fr: 'Réseaux sociaux', de: 'Soziale Netzwerke', es: 'Redes sociales' };
  for (const [language, title] of Object.entries(expected)) {
    const copy = ownerSocialCopy(language);
    assert.equal(copy.social, title, `${language} title`);
    assert.ok(copy.notice.length > 30, `${language} preserves draft/publish guidance`);
    assert.ok(copy.save.length > 0, `${language} has a localized save action`);
  }
});

test('QR image and download URLs remain relative and use the canonical localized public path', () => {
  const html = renderToStaticMarkup(React.createElement(Component, { listing: { ...listing, canonical_path: '/pt/netherlands/amsterdam/cathedral-steel', is_owner_preview: true }, initialSection: 'contact' }));
  assert.match(html, /src="\/api\/microsite\/qr-code\/\?path=%2Fpt%2Fnetherlands%2Famsterdam%2Fcathedral-steel"/);
  assert.match(html, /href="\/api\/microsite\/qr-code\/\?path=%2Fpt%2Fnetherlands%2Famsterdam%2Fcathedral-steel&amp;format=png"/);
  assert.match(html, /href="\/api\/microsite\/qr-code\/\?path=%2Fpt%2Fnetherlands%2Famsterdam%2Fcathedral-steel&amp;format=svg"/);
  assert.match(html, /Download QR code \(PNG\)/);
  assert.match(html, /Download QR code \(SVG\)/);
  assert.doesNotMatch(html, /9052|localhost|staging\.listacross/);
});

test('QR destination wording is localized in all supported MicroSite languages', () => {
  const expected = {
    en: 'Scan to open this public business MicroSite on ListAcrossEU.',
    pt: 'Leia para abrir este MicroSite público da empresa na ListAcrossEU.',
    nl: 'Scan om deze openbare bedrijfsmicrosite op ListAcrossEU te openen.',
    fr: 'Scannez pour ouvrir ce MicroSite public sur ListAcrossEU.',
    de: 'Scannen Sie, um dieses öffentliche Unternehmens-MicroSite auf ListAcrossEU zu öffnen.',
    es: 'Escanea para abrir este MicroSite público en ListAcrossEU.',
  };
  for (const [lang, wording] of Object.entries(expected)) {
    assert.equal(getActualMicroSiteUiCopy(lang).scanQrDestination, wording, `${lang} source translation`);
    const html = renderToStaticMarkup(React.createElement(Component, { listing, lang, initialSection: 'contact' }));
    assert.ok(html.includes(wording), `${lang} QR destination wording`);
  }
});

test('public language selector hides without additional translations and respects the source language', () => {
  const completed = renderToStaticMarkup(React.createElement(LanguageSelector, { lang: 'en', primary: 'en', ready: ['en', 'pt', 'es'], onChange: () => {} }));
  assert.match(completed, /<option value="en"/);
  assert.match(completed, /<option value="pt"/);
  assert.match(completed, /<option value="es"/);
  const incomplete = renderToStaticMarkup(React.createElement(LanguageSelector, { lang: 'en', primary: 'en', ready: ['en'], onChange: () => {} }));
  assert.equal(incomplete, '');
  const germanSource = renderToStaticMarkup(React.createElement(LanguageSelector, { lang: 'en', primary: 'de', ready: ['de', 'fr'], onChange: () => {} }));
  assert.match(germanSource, /<option value="de"[^>]*selected=""/);
  assert.match(germanSource, /<option value="fr"/);
  assert.doesNotMatch(germanSource, /<option value="en"/);
});

test('map is hidden for missing or private address; QR remains when the address is missing', () => {
  for (const privateListing of [
    { ...listing, address_line1: '', address: '', postal_code: '' },
    { ...listing, visibility: { address: false, city: true } },
    { ...listing, visibility: { address: true, city: false } },
    { ...listing, microsite_contact_map_enabled: false },
  ]) {
    const html = renderToStaticMarkup(React.createElement(Component, { listing: privateListing, lang: 'pt', initialSection: 'contact' }));
    assert.doesNotMatch(html, /data-microsite-contact-map/);
    assert.match(html, /data-microsite-contact-qr/);
  }
});

test('Google Maps consent persists separately and storage failures remain consent-safe', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) || null, setItem: (key, value) => values.set(key, value) };
  assert.equal(mapConsent.hasGoogleMapsEmbedConsent(storage), false);
  mapConsent.grantGoogleMapsEmbedConsent(storage);
  assert.equal(mapConsent.hasGoogleMapsEmbedConsent(storage), true);
  assert.equal(mapConsent.hasGoogleMapsEmbedConsent({ getItem: () => { throw new Error('blocked'); } }), false);
});

test('disabled QR disappears and a single remaining contact resource is centered', () => {
  const html = renderToStaticMarkup(React.createElement(Component, { listing: { ...listing, microsite_contact_map_enabled: false, microsite_contact_qr_enabled: true }, initialSection: 'contact' }));
  assert.doesNotMatch(html, /data-microsite-contact-map/);
  assert.match(html, /sm:max-w-2xl/);
  const withoutQr = renderToStaticMarkup(React.createElement(Component, { listing: { ...listing, microsite_contact_qr_enabled: false }, initialSection: 'contact' }));
  assert.doesNotMatch(withoutQr, /data-microsite-contact-qr/);
});

test('Portuguese contact page localizes the QR heading', () => {
  const html = renderToStaticMarkup(React.createElement(Component, { listing, lang: 'pt', initialSection: 'contact' }));
  assert.match(html, /Visite Published Test Business na ListAcrossEU/);
});

test('Business/Home remains available while operations can suppress unavailable optional sections', () => {
  const html = renderToStaticMarkup(React.createElement(Component, {
    listing: { ...listing, microsite_defaults: { business: { available_to_businesses: false }, faq: { available_to_businesses: false } } },
  }));
  assert.match(html, /data-active-section="business"/);
  assert.match(html, /data-microsite-content-section="business"(?! hidden)/);
  assert.doesNotMatch(html, /data-microsite-content-section="faq"|Published question\?/);
});

test('published formatting, benefits and videos render without loading a player on first paint', () => {
  const rich = { ...listing, about_rich: '<strong>Published about text</strong>',
    why_choose_items: [{ id: 'fast_response', title: 'Response time', description: 'Same-day replies' }],
    microsite_videos: [{ id: 'intro', youtube_id: 'abcdefghijk', title: 'Meet the team' }] };
  const html = renderToStaticMarkup(React.createElement(Component, { listing: rich }));
  assert.match(html, /<strong>Published about text<\/strong>/);
  assert.match(html, /Same-day replies/);
  assert.match(html, /data-microsite-content-section="videos"/);
  assert.match(html, /Play video: Meet the team/);
  assert.doesNotMatch(html, /<iframe/);
});

test('Videos defaults to the featured video and hides the carousel until expanded', () => {
  const videos = { ...listing, microsite_videos: [
    { id: 'featured', youtube_id: 'abcdefghijk', title: 'Featured performance', description: 'Featured video details' },
    { id: 'second', youtube_id: 'bcdefghijkl', title: 'Second performance', description: 'Second video details' },
  ], microsite_featured_video_id: 'featured', youtube_channel_url: 'https://www.youtube.com/@cathedralsteel' };
  const html = renderToStaticMarkup(React.createElement(Component, { listing: videos, lang: 'en' }));
  assert.match(html, /Featured performance/);
  assert.match(html, /Featured video details/);
  assert.match(html, /See more videos/);
  assert.match(html, /aria-expanded="false"/);
  assert.doesNotMatch(html, /id="microsite-video-carousel"/);
  assert.doesNotMatch(html, /Second performance/);
  assert.match(html, /href="https:\/\/www\.youtube\.com\/@cathedralsteel"[^>]*>YouTube channel/);
  const order = [
    html.indexOf('Play video: Featured performance'),
    html.indexOf('<h3 class="font-bold">Featured performance</h3>'),
    html.indexOf('See more videos'),
    html.indexOf('Featured video details'),
    html.indexOf('YouTube channel'),
  ];
  assert.ok(order.every((position, index) => position >= 0 && (index === 0 || position > order[index - 1])), 'video player, title, expansion button, description, and channel link are ordered');
});

test('single video omits the expansion action and carousel', () => {
  const html = renderToStaticMarkup(React.createElement(Component, { listing: {
    ...listing,
    microsite_videos: [{ id: 'only', youtube_id: 'abcdefghijk', title: 'Only performance', description: 'Only video details' }],
  } }));
  assert.match(html, /Only performance/);
  assert.doesNotMatch(html, /See more videos|Show less|microsite-video-carousel/);
});

test('section data preserves registered order and active state contract', () => {
  const html = renderToStaticMarkup(React.createElement(Component, { listing, lang: 'nl' }));
  const navKeys = ['Business', 'About', 'Services', 'Why Choose Us', 'Photos', 'Hours', 'FAQ', 'Contacts'];
  let previous = -1;
  for (const label of navKeys) {
    const index = html.indexOf(`>${label}</button>`);
    assert.ok(index > previous, `${label} remains in navigation order`);
    previous = index;
  }
  assert.match(html, /data-active-section="business"/);
});

test('homepage omits category badges while retaining the centered identity, short description, location, and contact action', () => {
  const category = {
    id: 11,
    name: 'Clothing Store',
    slug: 'clothing-store',
    is_public: true,
    visibility_mode: 'normal',
    directory_link_eligible: true,
  };
  const html = renderToStaticMarkup(React.createElement(Component, {
    listing: { ...listing, category, additional_categories: [{ ...category, id: 12, name: 'Photographic activities' }] },
    lang: 'en',
  }));
  assert.match(html, /data-microsite-home-content/);
  assert.match(html, /data-microsite-home-content="true" class="mx-auto flex w-full max-w-3xl flex-col items-center[^\"]*text-center/);
  assert.match(html, /Published Test Business/);
  assert.match(html, /Published about text/);
  assert.match(html, /Amsterdam/);
  assert.match(html, /Netherlands/);
  assert.match(html, /data-contact-grid="contact"/);
  assert.doesNotMatch(html, /data-category|Clothing Store|Photographic activities|directory_link_eligible/);
  assert.doesNotMatch(html, /data-contact-grid="business"/);
  const order = ['logo', 'business-name', 'description', 'location', 'contact'].map((key) => html.indexOf(`data-microsite-home-element="${key}"`));
  assert.ok(order.every((position, index) => position >= 0 && (index === 0 || position > order[index - 1])), 'homepage elements retain the approved vertical order');
  assert.match(html, /data-microsite-home-element="contact"[^>]*>Contact</);
});
