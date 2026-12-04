import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const native = createRequire(import.meta.url);
const copy = {
  appearanceSettings: 'Appearance settings', manageContent: 'Manage content', restoreDefaults: 'Reset to Defaults', showSection: 'Show section',
  unavailableSection: 'Unavailable publicly', preview: 'Preview', editMode: 'Edit mode', editModeOn: 'On', editModeOff: 'Off',
  editTitle: 'Edit section title', sectionTitle: 'Section title', apply: 'Apply', cancel: 'Cancel', background: 'Background',
  backgroundMode: 'Mode', image: 'Image', gradient: 'Gradient', replaceImage: 'Replace image', uploadImage: 'Upload image', removeImage: 'Remove image',
  backgroundColour: 'Colour', gradientStart: 'Gradient start', gradientEnd: 'Gradient end', gradientDirection: 'Direction',
  topToBottom: 'Top to bottom', leftToRight: 'Left to right', diagonal: 'Diagonal', overlay: 'Overlay', overlayColour: 'Colour', overlayOpacity: 'Opacity',
  typography: 'Typography', headingColour: 'Heading text colour', bodyTextColour: 'Body text colour', visibilityAndBorder: 'Visibility and border',
  linkColour: 'Link colour', linkHoverColour: 'Link hover colour',
  borderColour: 'Border colour', borderWidth: 'Border width', sectionSpacing: 'Section spacing', appearanceHelp: 'Preview updates immediately.', expandAll: 'Expand all', collapseAll: 'Collapse all',
  restoreDefaultOrder: 'Restore default order', moveUp: 'Move section up', moveDown: 'Move section down', unsavedAppearance: 'Unsaved appearance changes.', savePublishHint: 'Save and publish.',
};

function load(filename) {
  if (!existsSync(filename)) {
    const sourceFile = ['.tsx', '.ts', '.jsx', '.js'].map((extension) => `${filename}${extension}`).find(existsSync);
    if (sourceFile) filename = sourceFile;
  }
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
const micrositeAppearance = load(resolve('src/lib/micrositeAppearance.ts'));
const resolveAppearance = micrositeAppearance.resolvePublishedMicrositeAppearance;
const dashboardClient = readFileSync(resolve('src/components/dashboard/DashboardPageClient.tsx'), 'utf8');
const baseProps = {
  section: 'about', label: 'About Us', lang: 'en', appearance: {
    background_mode: 'gradient', background_image: '/media/section-banner.webp', background_color: '#123456', overlay_color: '#001122',
    overlay_opacity: 0.4, gradient_color_1: '#123456', gradient_color_2: '#ABCDEF', gradient_direction: 'to right',
    heading_color: '#FFFFFF', body_text_color: '#EEEEEE', link_color: '#AABBCC', link_hover_color: '#DDEEFF', border_color: '#2563EB', border_width: 3,
  }, visible: true, available: true, uploading: false,
  onAppearanceChange() {}, onVisibilityChange() {}, onRestoreDefaults() {}, onUploadBackground() {}, onRemoveBackground() {},
};

test('appearance panel groups controls responsively and can open directly inside the editor popup', () => {
  const html = renderToStaticMarkup(React.createElement(AppearancePanel, baseProps));
  assert.match(html, /<details[^>]*data-microsite-appearance-panel="about"/);
  assert.doesNotMatch(html, /<details[^>]*\bopen(?:="")?/);
  assert.match(html, /md:grid-cols-2 lg:grid-cols-4/);
  for (const label of ['Background', 'Overlay', 'Typography', 'Visibility and border', 'Heading text colour', 'Body text colour', 'Link colour', 'Link hover colour', 'Border width']) {
    assert.ok(html.includes(label), `${label} control group renders`);
  }
  for (const input of ['about Mode', 'about Gradient start', 'about Gradient end', 'about Direction', 'about Opacity', 'about Heading text colour', 'about Body text colour', 'about Link colour', 'about Link hover colour', 'Show section', 'about Border width']) {
    assert.ok(html.includes(`aria-label="${input}"`), `${input} control renders`);
  }
  const colourPickers = [...html.matchAll(/<input[^>]*type="color"[^>]*class="([^"]+)"/g)];
  assert.equal(colourPickers.length, 8, 'all eight colour pickers remain available');
  assert.ok(colourPickers.every(([, className]) => className.includes('w-full')), 'each colour picker fills its available column');
  assert.match(html, /type="range"[^>]*class="mt-3 block w-full"/);
  assert.match(html, /type="range"[^>]*class="mt-2 block w-full"/);
  assert.match(html, /Reset to Defaults/);
  const expanded = renderToStaticMarkup(React.createElement(AppearancePanel, { ...baseProps, expanded: true }));
  assert.match(expanded, /<details[^>]*\bopen=""[^>]*data-microsite-appearance-panel="about"/);
  const editor = readFileSync(resolve('src/components/dashboard/EditMicrositePage.tsx'), 'utf8');
  assert.match(editor, /selected\?\.section === id && panelOpen[\s\S]*?<MicroSiteAppearancePanel[^>]*expanded/);
  assert.doesNotMatch(editor, /Use this section’s appearance controls above/);
});

test('section reset persists only the selected section and keeps the shared reset control in each section panel', () => {
  const editor = readFileSync(resolve('src/components/dashboard/EditMicrositePage.tsx'), 'utf8');
  const reset = editor.slice(editor.indexOf('const restoreSectionDefaults'), editor.indexOf('const accordionPanels'));
  assert.match(reset, /await resetAppearance\(section\)/);
  assert.match(reset, /delete appearance\[section\]/);
  assert.match(reset, /delete backgrounds\[section\]/);
  assert.match(reset, /next\.delete\(section\)/);
  assert.match(editor, /onRestoreDefaults=\{\(\) => restoreSectionDefaults\(id\)\}/);
  assert.match(editor, /pageOrder\.map/);
  assert.match(editor, /OWNER_MICROSITE_SECTIONS\.find/);
  assert.match(editor, /Section appearance reset to the current Operations defaults\./);

  const client = readFileSync(resolve('src/components/dashboard/DashboardPageClient.tsx'), 'utf8');
  const resetRequest = client.slice(client.indexOf('async function resetMicrositeAppearance'), client.indexOf('async function publishClaimedListing'));
  assert.match(resetRequest, /method: 'PATCH'/);
  assert.match(resetRequest, /JSON\.stringify\(\{ reset_appearance_section: section \}\)/);
  assert.doesNotMatch(resetRequest, /description:|section_enabled:|microsite_page_order:/);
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

test('links inherit body colour by default and individual published overrides win over platform defaults', () => {
  const inherited = resolveAppearance({ microsite_defaults: { products: { body_text_color: '#F1F5F9' } } }, 'products');
  assert.equal(inherited.link_color, '#F1F5F9');
  assert.equal(inherited.link_hover_color, '#F1F5F9');
  const custom = resolveAppearance({
    microsite_defaults: { products: { link_color: '#AABBCC', link_hover_color: '#DDEEFF' } },
    microsite_appearance: { products: { link_color: '#123456', link_hover_color: '#654321' } },
  }, 'products');
  assert.equal(custom.link_color, '#123456');
  assert.equal(custom.link_hover_color, '#654321');
});

test('removing an image override restores Operations background inheritance without clearing other appearance overrides', () => {
  const source = {
    microsite_defaults: { about: { background_mode: 'image', background_image: '/ops/about.webp', background_color: '#AABBCC' } },
    microsite_backgrounds: { about: '/owner/about.webp', faq: '/owner/faq.webp' },
    microsite_appearance: {
      about: { background_mode: 'image', background_image: '/owner/about.webp', background_color: '#123456', gradient_color_1: '#112233', gradient_color_2: '#445566', gradient_direction: 'to right', overlay_color: '#0F172A', overlay_opacity: 0.4, heading_color: '#FFFFFF', border_color: '#2563EB' },
      faq: { background_mode: 'image', background_image: '/owner/faq.webp' },
    },
  };

  const cleared = micrositeAppearance.removeMicrositeBackgroundOverride(source, 'about');

  assert.equal(cleared.microsite_backgrounds.about, undefined);
  assert.equal(cleared.microsite_backgrounds.faq, '/owner/faq.webp');
  assert.deepEqual(cleared.microsite_appearance.about, { overlay_color: '#0F172A', overlay_opacity: 0.4, heading_color: '#FFFFFF', border_color: '#2563EB' });
  assert.equal(cleared.microsite_appearance.faq.background_image, '/owner/faq.webp');
  assert.equal(resolveAppearance({ ...source, ...cleared }, 'about').background_image, '/ops/about.webp');
});

test('operations defaults expose both link controls and catalogue cards do not impose a background fill', () => {
  const defaultsPage = readFileSync(resolve('src/components/MicrositeDefaultsManager.tsx'), 'utf8');
  const microsite = readFileSync(resolve('src/components/business/SinglePageClaimedMicroSite.tsx'), 'utf8');
  assert.match(defaultsPage, /color\("link_color", "Link colour"/);
  assert.match(defaultsPage, /color\("link_hover_color", "Link hover colour"/);
  assert.doesNotMatch(microsite, /article[^>]*bg-white\/10/);
  assert.doesNotMatch(microsite, /<div[^>]*bg-white\/15/);
  assert.match(microsite, /data-microsite-subsection=\{key\}/);
});

test('background uploads retain the server validation reason and activate the uploaded image in the preview', () => {
  assert.match(dashboardClient, /typeof data\.detail === 'string' \? data\.detail\.trim\(\)\.slice\(0, 240\)/);
  assert.match(dashboardClient, /background_mode: 'image'/);
  assert.match(dashboardClient, /resolveBackgroundUploadUrl\(data, section\)/);
});

test('Products and Services use their section frame once and nested content inherits the parent background', () => {
  const renderer = readFileSync(resolve('src/components/business/SinglePageClaimedMicroSite.tsx'), 'utf8');
  const direct = renderer.slice(renderer.indexOf("if ((key === 'products' || key === 'services')"), renderer.indexOf("if (key === 'what_we_do')"));
  const nested = renderer.slice(renderer.indexOf('nestedWhatWeDoSections.map'), renderer.indexOf("if (key === 'why_choose')"));

  assert.doesNotMatch(direct, /subsectionAppearanceStyle|subsectionOverlayStyle|backgroundColor:.*#0F172A/);
  assert.match(nested, /className="[^"]*bg-transparent[^"]*text-inherit/);
  assert.doesNotMatch(nested, /subsectionAppearanceStyle|subsectionOverlayStyle|backgroundColor\s*:|backgroundImage\s*:/);
  assert.match(renderer, /appearance=\{appearance\(active\)\}/);
});
