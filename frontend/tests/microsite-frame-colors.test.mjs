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
  assert.match(html, /:where\(:not\(svg\):not\(svg \*\)\)/);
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
