import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const native = createRequire(import.meta.url);
const copy = {
  appearanceSettings: 'Appearance settings', manageContent: 'Manage content', restoreDefaults: 'Restore defaults', showSection: 'Show section',
  unavailableSection: 'Unavailable publicly', preview: 'Preview', editMode: 'Edit mode', editModeOn: 'On', editModeOff: 'Off',
  editTitle: 'Edit section title', sectionTitle: 'Section title', apply: 'Apply', cancel: 'Cancel', background: 'Background',
  backgroundMode: 'Mode', image: 'Image', gradient: 'Gradient', replaceImage: 'Replace image', uploadImage: 'Upload image', removeImage: 'Remove image',
  backgroundColour: 'Colour', gradientStart: 'Gradient start', gradientEnd: 'Gradient end', gradientDirection: 'Direction',
  topToBottom: 'Top to bottom', leftToRight: 'Left to right', diagonal: 'Diagonal', overlay: 'Overlay', overlayColour: 'Colour', overlayOpacity: 'Opacity',
  typography: 'Typography', headingColour: 'Heading text colour', bodyTextColour: 'Body text colour', visibilityAndBorder: 'Visibility and border',
  borderColour: 'Border colour', borderWidth: 'Border width', appearanceHelp: 'Preview updates immediately.', expandAll: 'Expand all', collapseAll: 'Collapse all',
  restoreDefaultOrder: 'Restore default order', moveUp: 'Move section up', moveDown: 'Move section down', unsavedAppearance: 'Unsaved appearance changes.', savePublishHint: 'Save and publish.',
};

function load(filename) {
  const compiledModule = { exports: {} };
  const source = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const mockedRequire = (name) => {
    if (name === '@/i18n/translations') return { getMicroSiteEditorCopy: () => copy };
    if (name === 'react/jsx-runtime') return native(name);
    if (name.startsWith('@/')) return load(resolve('src', name.slice(2)));
    if (name.startsWith('.')) return load(resolve(dirname(filename), name));
    return native(name);
  };
  vm.runInThisContext(`(function(require,module,exports){${source}\n})`)(mockedRequire, compiledModule, compiledModule.exports);
  return compiledModule.exports;
}

const AppearancePanel = load(resolve('src/components/dashboard/MicroSiteAppearancePanel.tsx')).default;
const dashboardClient = readFileSync(resolve('src/components/dashboard/DashboardPageClient.tsx'), 'utf8');
const baseProps = {
  section: 'about', label: 'About Us', lang: 'en', appearance: {
    background_mode: 'gradient', background_image: '/media/section-banner.webp', background_color: '#123456', overlay_color: '#001122',
    overlay_opacity: 0.4, gradient_color_1: '#123456', gradient_color_2: '#ABCDEF', gradient_direction: 'to right',
    heading_color: '#FFFFFF', body_text_color: '#EEEEEE', border_color: '#2563EB', border_width: 3,
  }, visible: true, available: true, uploading: false,
  onAppearanceChange() {}, onVisibilityChange() {}, onRestoreDefaults() {}, onUploadBackground() {}, onRemoveBackground() {},
};

test('appearance panel groups controls responsively and can open directly inside the editor popup', () => {
  const html = renderToStaticMarkup(React.createElement(AppearancePanel, baseProps));
  assert.match(html, /<details[^>]*data-microsite-appearance-panel="about"/);
  assert.doesNotMatch(html, /<details[^>]*\bopen(?:="")?/);
  assert.match(html, /md:grid-cols-2 lg:grid-cols-4/);
  for (const label of ['Background', 'Overlay', 'Typography', 'Visibility and border', 'Heading text colour', 'Body text colour', 'Border width']) {
    assert.ok(html.includes(label), `${label} control group renders`);
  }
  for (const input of ['about Mode', 'about Gradient start', 'about Gradient end', 'about Direction', 'about Opacity', 'about Heading text colour', 'about Body text colour', 'Show section', 'about Border width']) {
    assert.ok(html.includes(`aria-label="${input}"`), `${input} control renders`);
  }
  const colourPickers = [...html.matchAll(/<input[^>]*type="color"[^>]*class="([^"]+)"/g)];
  assert.equal(colourPickers.length, 6, 'all six colour pickers remain available');
  assert.ok(colourPickers.every(([, className]) => className.includes('w-full')), 'each colour picker fills its available column');
  assert.match(html, /type="range"[^>]*class="mt-3 block w-full"/);
  assert.match(html, /type="range"[^>]*class="mt-2 block w-full"/);
  assert.match(html, /Restore defaults/);
  const expanded = renderToStaticMarkup(React.createElement(AppearancePanel, { ...baseProps, expanded: true }));
  assert.match(expanded, /<details[^>]*\bopen=""[^>]*data-microsite-appearance-panel="about"/);
  const editor = readFileSync(resolve('src/components/dashboard/EditMicrositePage.tsx'), 'utf8');
  assert.match(editor, /selected\?\.section === id && panelOpen[\s\S]*?<MicroSiteAppearancePanel[^>]*expanded/);
  assert.doesNotMatch(editor, /Use this section’s appearance controls above/);
});

test('image mode shows the existing filename and keeps replace and remove actions available', () => {
  const html = renderToStaticMarkup(React.createElement(AppearancePanel, { ...baseProps, appearance: { ...baseProps.appearance, background_mode: 'image' } }));
  assert.match(html, /section-banner\.webp/);
  assert.match(html, /Replace image/);
  assert.match(html, /Remove image/);
});

test('visibility remains disabled for unavailable sections and the business home section', () => {
  const unavailable = renderToStaticMarkup(React.createElement(AppearancePanel, { ...baseProps, available: false }));
  assert.match(unavailable, /Unavailable publicly/);
  assert.match(unavailable, /aria-label="Show section"[^>]*disabled=""/);
  const business = renderToStaticMarkup(React.createElement(AppearancePanel, { ...baseProps, section: 'business', label: 'Business' }));
  assert.match(business, /aria-label="Show section"[^>]*disabled=""/);
});

test('successful background uploads activate the image in the preview', () => {
  assert.match(dashboardClient, /background_mode: 'image'/);
  assert.match(dashboardClient, /resolveBackgroundUploadUrl\(data, section\)/);
});
