import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import ts from 'typescript';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const native = createRequire(import.meta.url);
function load(filename) {
  const compiledModule = { exports: {} };
  const source = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const mockedRequire = (name) => {
    if (name === '@/components/UserSuppliedLink') return { __esModule: true, default: ({ href, children }) => React.createElement('a', { href }, children) };
    if (name === 'react/jsx-runtime') return native(name);
    if (name.startsWith('@/')) return load(resolve('src', name.slice(2)));
    if (name.startsWith('.')) return load(resolve(dirname(filename), name));
    return native(name);
  };
  vm.runInThisContext(`(function(require,module,exports){${source}\n})`)(mockedRequire, compiledModule, compiledModule.exports);
  return compiledModule.exports;
}

const MicroSiteFrame = load(resolve('src/components/business/MicroSiteFrame.tsx')).default;

test('section frame applies separate heading and body colours to content despite utility colour classes', () => {
  const html = renderToStaticMarkup(React.createElement(MicroSiteFrame, {
    active: 'about', sections: [{ key: 'about', label: 'About' }], direction: 'next', onSelect: () => {},
    appearance: { heading_color: '#AABBCC', body_text_color: '#223344', text_color: '#FFFFFF' },
  }, React.createElement('div', null,
    React.createElement('h2', { className: 'text-white' }, 'Heading'),
    React.createElement('p', { className: 'text-white' }, 'Paragraph'),
  )));
  assert.match(html, /data-microsite-text-content/);
  assert.match(html, /h1, \[data-microsite-text-content\] h2/);
  assert.match(html, /#AABBCC/);
  assert.match(html, /#223344/);
  assert.match(html, /color:#223344/);
  assert.match(html, /:where\(:not\(svg\):not\(svg \*\):not\(\[data-microsite-preserve-color\]\)\)/);
  assert.match(html, /#AABBCC/);
});

test('owner editor preview can hide its duplicate section navigation', () => {
  const html = renderToStaticMarkup(React.createElement(MicroSiteFrame, {
    active: 'about', sections: [{ key: 'about', label: 'About' }], direction: 'next', onSelect: () => {},
    hideSectionNavigation: true, appearance: {},
  }, React.createElement('div', null, 'MicroSite content')));
  assert.doesNotMatch(html, /aria-label="MicroSite sections"/);
  assert.match(html, /data-microsite-text-content/);
});

test('shared MicroSite frame keeps section navigation and the website link without previous/next page buttons', () => {
  const html = renderToStaticMarkup(React.createElement(MicroSiteFrame, {
    active: 'about',
    sections: [{ key: 'business', label: 'Business' }, { key: 'about', label: 'About Us' }, { key: 'videos', label: 'Videos' }],
    direction: 'next', onSelect: () => {}, website: 'https://example.test', appearance: {},
  }, React.createElement('div', null, 'MicroSite content')));
  assert.match(html, /aria-label="MicroSite sections"/);
  assert.match(html, />Business<\/button>/);
  assert.match(html, />Videos<\/button>/);
  assert.match(html, /href="https:\/\/example\.test"/);
  assert.doesNotMatch(html, /&lt;&lt;|&gt;&gt;/);
});

test('inner-page header keeps brand left and stacks language above utility links at the right', () => {
  const html = renderToStaticMarkup(React.createElement(MicroSiteFrame, {
    active: 'about',
    sections: [
      { key: 'business', label: 'Business' }, { key: 'about', label: 'About Us' },
      { key: 'hours', label: 'Opening Times' }, { key: 'faq', label: 'FAQ' }, { key: 'contact', label: 'Contacts' },
    ],
    direction: 'next', onSelect: () => {}, appearance: {},
    identity: React.createElement('div', { 'data-inner-brand-content': true }, 'Logo Cathedral Steel'),
    languageSelector: React.createElement('div', { 'data-language-switcher': true }, 'English'),
  }, React.createElement('div', null, 'About content')));
  assert.match(html, /data-microsite-header-variant="inner"/);
  assert.match(html, /data-microsite-inner-identity[^>]*>[\s\S]*data-inner-brand-content/);
  assert.match(html, /data-microsite-header-controls="true" class="ml-auto flex min-w-0 shrink-0 flex-col items-end/);
  const language = html.indexOf('data-language-switcher');
  const utility = html.indexOf('data-microsite-utility-links');
  const mainNavigation = html.indexOf('data-microsite-main-links');
  assert.ok(language >= 0 && utility > language && mainNavigation > utility, 'language, utility links, and main navigation appear in the required order');
});

test('homepage header variant leaves the centered business identity in homepage content', () => {
  const html = renderToStaticMarkup(React.createElement(MicroSiteFrame, {
    active: 'business', sections: [{ key: 'business', label: 'Business' }, { key: 'about', label: 'About Us' }],
    direction: 'next', onSelect: () => {}, appearance: {}, homepageLayout: true,
    identity: React.createElement('div', { 'data-inner-only-brand': true }, 'Inner page brand'),
  }, React.createElement('div', { 'data-microsite-home-content': true, className: 'flex flex-col items-center text-center' },
    React.createElement('div', { 'data-microsite-home-element': 'logo' }, 'Logo'),
    React.createElement('h1', { 'data-microsite-home-element': 'business-name' }, 'Cathedral Steel'),
  )));
  assert.match(html, /data-microsite-header-variant="homepage"/);
  assert.doesNotMatch(html, /data-inner-only-brand/);
  assert.match(html, /data-microsite-home-content="true" class="flex flex-col items-center text-center"/);
  assert.ok(html.indexOf('data-microsite-home-element="logo"') < html.indexOf('data-microsite-home-element="business-name"'));
});
