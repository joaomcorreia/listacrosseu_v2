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
    if (name === '@/components/UserSuppliedLink') return { __esModule: true, default: ({ href, className, children }) => React.createElement('a', { href, className }, children) };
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
    if (name === '@/i18n/translations') return { getMicroSiteUiCopy: () => ({ business: 'Business', about: 'About', whatWeDo: 'Services', whyChoose: 'Why Choose Us', products: 'Products', services: 'Services', photos: 'Photos', hours: 'Hours', faq: 'FAQ', contact: 'Contact', navigation: 'MicroSite sections', languagesSpoken: 'Languages', seeMoreVideos: 'See more videos', showLess: 'Show less', previous: 'Previous', next: 'Next', localBusinessServices: 'Local business services' }) };
    if (name === './MicroSiteFlag') return { __esModule: true, default: () => null };
    if (name === 'lucide-react') return { ChevronLeft: () => null, ChevronRight: () => null, Mail: () => null, MapPin: () => null, MessageCircle: () => null, Phone: () => null };
    if (name === '@/lib/micrositeAppearance') return { resolvePublishedMicrositeAppearance: () => ({}) };
    if (name === 'react/jsx-runtime') return native(name);
    if (name.startsWith('@/')) return load(resolve('src', name.slice(2)));
    if (name.startsWith('.')) return load(resolve(dirname(filename), name));
    return native(name);
  };
  vm.runInThisContext(`(function(require,module,exports){${source}\n})`)(mockedRequire, compiledModule, compiledModule.exports);
  return compiledModule.exports;
}

const Component = load(resolve('src/components/business/SinglePageClaimedMicroSite.tsx')).default;
const Frame = load(resolve('src/components/business/MicroSiteFrame.tsx')).default;

const listing = {
  name: 'Published Test Business',
  business_type: 'Published business type',
  description: 'Published about text',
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

test('public and owner preview frames use full-width branding while retaining section appearance', () => {
  const common = {
    active: 'business', sections: [{ key: 'business', label: 'Business' }, { key: 'about', label: 'About' }],
    appearance: { background_mode: 'image', background_image: '/section.webp', background_color: '#123456', overlay_color: '#234567', overlay_opacity: .4, body_text_color: '#222222', heading_color: '#333333', border_color: '#456789', border_width: 4, text_color: '#fff' },
    direction: 'next', onSelect: () => {}, identity: React.createElement('div', { 'data-microsite-brand': true }, 'Test Business'),
    languageSelector: React.createElement('label', null, 'Language'), navigationLabel: 'MicroSite sections', website: 'https://example.test',
  };
  const publicHtml = renderToStaticMarkup(React.createElement(Frame, common, React.createElement('div', null, 'Public content')));
  assert.match(publicHtml, /data-microsite-header/);
  assert.match(publicHtml, /data-microsite-brand/);
  assert.match(publicHtml, /aria-label="MicroSite sections"/);
  assert.match(publicHtml, /class="[^"]*max-w-none[^"]*rounded-none[^"]*border/);
  assert.match(publicHtml, /background-image:url\(&quot;\/section\.webp&quot;\)/);
  assert.match(publicHtml, /background-color:#234567/);
  assert.match(publicHtml, /border-color:#456789/);
  assert.match(publicHtml, /color:#222222/);

  const previewHtml = renderToStaticMarkup(React.createElement(Frame, { ...common, hideSectionNavigation: true }, React.createElement('div', null, 'Owner preview')));
  assert.match(previewHtml, /data-microsite-header/);
  assert.match(previewHtml, /data-microsite-brand/);
  assert.doesNotMatch(previewHtml, /aria-label="MicroSite sections"/);
  assert.match(previewHtml, /Owner preview/);
  assert.match(previewHtml, /background-image:url\(&quot;\/section\.webp&quot;\)/);
});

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

test('disabled and empty sections are not emitted into the initial markup', () => {
  const html = renderToStaticMarkup(React.createElement(Component, {
    listing: { ...listing, section_enabled: { ...listing.section_enabled, faq: false }, faq_items: [] },
    lang: 'nl',
  }));
  assert.doesNotMatch(html, /data-microsite-content-section="faq"/);
  assert.doesNotMatch(html, /Published question\?/);
  assert.match(html, />About</);
  assert.match(html, />Services</);
});

test('blank gallery values never render empty image sources', () => {
  const html = renderToStaticMarkup(React.createElement(Component, {
    listing: { ...listing, gallery_images: ['', '   ', 'https://example.test/valid-photo.jpg'] },
  }));
  assert.doesNotMatch(html, /<img[^>]+src=""/);
  assert.doesNotMatch(html, /<img[^>]+src="\s+"/);
  assert.match(html, /valid-photo\.jpg/);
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
  assert.match(html, /Play Meet the team/);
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
    html.indexOf('Play Featured performance'),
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

test('section selection keeps enabled navigation order and active state contract', () => {
  const html = renderToStaticMarkup(React.createElement(Component, { listing, lang: 'nl' }));
  const navKeys = ['Business', 'About', 'Services', 'Why Choose Us', 'Photos', 'Hours', 'FAQ', 'Contact'];
  let previous = -1;
  for (const label of navKeys) {
    const index = html.indexOf(`>${label}</button>`);
    assert.ok(index > previous, `${label} remains in navigation order`);
    previous = index;
  }
  assert.match(html, /data-active-section="business"/);
});

test('eligible claimed MicroSite category badges link to localized canonical routes in all six languages', () => {
  const cases = [
    ['en', 'Clothing Store', 'clothing-store', '/en/categories/clothing-store'],
    ['pt', 'Loja de Roupa', 'loja-de-roupa', '/pt/categorias/loja-de-roupa'],
    ['nl', 'Kledingwinkel', 'kledingwinkel', '/nl/categorieen/kledingwinkel'],
    ['fr', 'Magasin de vêtements', 'magasin-de-vetements', '/fr/categories/magasin-de-vetements'],
    ['de', 'Bekleidungsgeschäft', 'bekleidungsgeschaft', '/de/kategorien/bekleidungsgeschaft'],
    ['es', 'Tienda de ropa', 'tienda-de-ropa', '/es/categorias/tienda-de-ropa'],
  ];
  const category = {
    id: 11,
    name: 'Clothing Store',
    slug: 'clothing-store',
    is_public: true,
    visibility_mode: 'normal',
    directory_link_eligible: true,
  };

  for (const [language, label, slug, href] of cases) {
    const html = renderToStaticMarkup(React.createElement(Component, {
      listing: { ...listing, category: { ...category, localized_name: label, localized_slug: slug } },
      lang: language,
    }));
    assert.ok(html.includes(`href="${href}"`), `${language} uses its canonical category route`);
    assert.ok(html.includes(`>${label}</a>`), `${language} renders the localized label as an anchor`);
  }
});
